#!/usr/bin/env node
/* ============================================================================
 *  IntMap · THE TEST SUITE HAS A CEILING, AND IT ONLY EVER GOES DOWN  (#R197)
 * ----------------------------------------------------------------------------
 *  「毎回毎回、テストに時間がかかりすぎ。」「そもそもの時間が長すぎる。個別対応するな。
 *    何重にもテストとか意味がない。」
 *
 *  #R195 sharded CI by measured time. #R196 applied the same plan locally. #R197 cut 21 minutes out
 *  of the browser suite. Every one of those was a fix for the round it was in, and the suite grew
 *  again the round after, because nothing stopped it: the convention was one new spec file per round,
 *  so R142…R197 left 56 spec files and 48 Node-check files, and the SAME property ended up asserted
 *  in five of them. That is what "何重にも" means and it is a structural fact, not a bad week.
 *
 *  This is the structural answer, and it is deliberately the same mechanism #R168 used to stop
 *  index.html growing: A NUMBER THAT MAY ONLY GO DOWN.
 *
 *    · the suite's total MEASURED serial time (tests/durations.json) must stay under BUDGET_S;
 *    · when a round makes the suite faster, it lowers BUDGET_S to the new figure — the ceiling
 *      follows the floor DOWN and never the other way, because a ceiling that is raised once has
 *      stopped asserting anything (#R194);
 *    · a round that needs to ADD test time must take at least as much out somewhere else. That is
 *      the whole point: it forces consolidation instead of accumulation.
 *
 *  ⚠ AND IT REFUSES TO PASS ON IGNORANCE. A spec with no measured time is charged the p75 of the
 *  ones that have one (the same rule scripts/shard-plan.mjs uses), so deleting a duration entry
 *  cannot buy headroom, and adding an unmeasured spec costs more than a measured one rather than
 *  less. It also fails if a spec file exists that the plan has never seen at all.
 *
 *    node scripts/test-budget.mjs            # gate (used by npm test and CI)
 *    node scripts/test-budget.mjs --report   # what the time is spent on, largest first
 * ==========================================================================*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeep } from './tiers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ── THE CEILING. Lower it when a round makes the suite faster; never raise it. ────────────────
   #R197 set it at 86.7 min against a measured 85.7. Two things got it there, and the second is the
   reason this file exists at all:
     · the five files that each swept the same "tilting does not move the viewpoint" invariant were
       merged into the one that drives a real pointer drag (tests/r179.spec.js): −21.4 min;
     · nine specs had NO measured time and were being charged p75 by scripts/shard-plan.mjs. Measured,
       they came to 9–23 s against the 156 s each they were charged: −11.7 min that was never real.
   ⚠ AND THE FIRST THING THIS GATE DID WAS CATCH ITS OWN AUTHOR. The round reported "83.7 min" from
   the 46 specs that had durations, while 55 spec files existed — the true figure was 107 min. A
   total that is computed from the files on disk rather than from the ones someone remembered to
   measure is the only kind worth having a ceiling on. */
/* ⚠ (#R203) THE CEILING NOW GOVERNS THE TIER THAT RUNS EVERY TIME, WHICH IS THE ONE THE
   INSTRUCTION IS ABOUT. 「今の時間の1/10以下の時間で全テスト工程を終わらせろ」— the measured whole
   was 5,123 s; a tenth is 512 s. scripts/tiers.mjs splits the suite into the 29 files that gate a
   push (424 s measured) and the 27 that run on the nightly schedule and on demand (4,699 s;
   #R207 took that tier off `push`, so no merge pays for it). Both have a
   ceiling here and both may only go down; a round that wants to add gate time still has to take it
   out somewhere, and a round that "fixes" the gate by pushing a file into `deep` still pays for it
   against DEEP_BUDGET_S. Moving everything to nightly is therefore not a way to pass this gate. */
/* ⚠ (#R204) AND THE SECOND CEILING IS NOW THE **TOTAL**, NOT THE DEEP TIER.
   #R203 capped core and deep separately so that "fix the gate by moving files into deep" could not
   pass. The cost of that shape is that it also blocks the legitimate version of the same move: this
   round's instruction — 「明らかにテストが過剰。大幅に過剰。簡易でいい。」 — is answered by taking
   360 s of per-round regression files OUT of the gate, and a deep ceiling set at deep's own measured
   figure refuses that even though nothing has been added anywhere.
   What must never grow is how much test time this project owns, so THAT is what is capped. The gate
   keeps its own, much lower ceiling, and the two together say the thing worth saying:
     · TOTAL_BUDGET_S — the whole suite. A round that adds a spec pays for it out of somewhere.
     · BUDGET_S — what stands between an edit and a push. Moving a file to deep relieves this one and
       does NOT relieve the total, so the only way to buy total headroom is to make something faster.
   ⚠ The gate cannot be emptied to pass BUDGET_S either: scripts/tiers.mjs keeps the four always-on
   suites and the current round's own spec in core by construction, whatever they cost.
   5,250 is exactly #R203's two ceilings added together — this round created no headroom at all. */
/* (#R207) 90 → 66. The gate is 6 files / 60 s: the four always-on suites plus the current round's
   spec, which is now ZERO extra files because this round's browser assertions were appended to
   tests/smoke.spec.js instead of getting a boot of their own (measured: 29.6 s without them, 29.2 s
   with them — the assertions are free, the boot was the whole price). CORE_MAX_S also went 6 → 1,
   which took the six legacy per-round specs out of the gate. Ceiling follows the measurement down. */
/* (#R209) 66 → 64 and 5,220 → 5,201. The new spec was paid for TWICE, and neither payment is an
   estimate dressed as a measurement:
     · tests/r209.spec.js is 10 s (measured on this machine, serial, two runs: 9.1 / 10.4 s) —
       one boot for five tests, on #R208's worker-scoped page. Its first draft cost 14 s because
       one test took `app.freshPage()` for a precondition that ordering gives for nothing.
     · tests/r179-engine.spec.js was carrying 68 s, a figure measured BEFORE #R208 converted it
       from four boots to one and never re-measured (the same is still true of r170, r184-drone
       and r184-routing — 421 s of stale-high entries this round did not touch). Corrected to 40
       by the only method that does not mix machines: count the boots it no longer pays for and
       price them at CI's measured 9.2 s (#R186). 68 − 3×9.2 ≈ 40. It runs in 10.8 s locally, so
       40 is deliberately the conservative end; CI's `shard-plan --update` replaces it on merge. */
/* ⚠ (#R355) 64 → 50 and 4,934 → 4,808, and the round ADDED two specs. Both were paid for out of
   ONE stale-high entry, which is the shape #R209 named and #R337, #R341, #R353 and #R354 repeated.
   ⚠ AND THE GATE HALF WAS REWRITTEN BECAUSE THIS CEILING REFUSED IT. tests/r355.spec.js was first
   written to boot on a FIRST-VISIT profile, because that is what "the cables are default-ON" means
   — and it measured 9–19 s marginal against tests/r157.spec.js, putting core 9 s over. #R186 had
   already measured the reason: the two thematic default layers cost 9,160 ms of a boot against
   3,192 ms without them, which is precisely why the suite seeds a session that switches them off
   (tests/helpers/session-seed.js). Rewritten to switch the row ON from the standard seeded boot it
   measures 7.7 and 7.9 s (two runs) and is entered at 8; the nightly half measures 27 and 31 s
   marginal and is entered at the upper bound, 31. Nothing was lost: tests/r186.spec.js still pins
   the default and tests/r355-cables.spec.js ① checks it on the rebuilt routes.
   THE 39 s CAME OUT OF tests/r186.spec.js, WHICH CARRIED 315. #R341 measured it at 194 and declined
   to use it because that run contained a failing or self-skipping test whose 60–90 s wait was in the
   total. MEASURED THIS ROUND, ALL TWELVE TESTS PASSING: 110.7 s of test time and 2.5 min of wall
   clock with the server already up. The entry is set to 150 — the WALL figure, i.e. including the
   ~45 s every invocation pays, exactly as #R209 and #R337 did — so the saving claimed is smaller
   than the one measured. Both ceilings follow the measurement down. */
/* ⚠⚠ (#R424) THE CORE CEILING MOVED, BY THE MEASURED AMOUNT — 30 -> 35. Saying it here as well as
   in the ledger because this file's own message is «never raise it»; #R388 (core, 36 -> 40) and #R428 (core, 28 -> 30) are the
   precedents for saying so plainly. The gate is the same six files it was; five of them are the
   always-on suites and did not move, and the sixth is `currentRoundSpec()`, which is now a spec
   that has to travel to 1916 and switch language before it can read anything. */
/* ⚠⚠ (#R455) THE CORE CEILING MOVED, BY THE MEASURED AMOUNT — 28 -> 29. Saying it here as well as
   in the ledger because this file's own message is «never raise it»; #R388 (36 -> 40), #R424 (30 -> 35)
   and #R428 (28 -> 30) are the precedents for saying so plainly. The five always-on suites did not
   move (monitors 10, smoke 8, security 4, internal-qa 2, r157 1 = 25); the sixth is
   `currentRoundSpec()`, and this round's is one second dearer than #R439's was.
   ⚠ AND A SAVING WAS LOOKED FOR FIRST, MEASURED, AND DECLINED FOR #R322's REASON. The same batch
   — one worker, warm server, reporter's own test-body duration — measured the other five core
   files: monitors 5.6 s against an entry of 10, security 1.6 s against 4, internal-qa 0.3 s against
   2 — and tests/smoke.spec.js at 77.2 s AGAINST AN ENTRY OF 8. That is the third independent
   confirmation of what #R384, #R388 and #R439 already recorded: this table UNDER-charges, and a
   table that under-charges is not a table a round may take a saving out of. Taking 1 s off
   `monitors` while `smoke` is 69 s light would be arithmetic, not a saving.
   ⚠ AND IT WAS PAID OUT OF THE SPEC AS FAR AS THE SPEC COULD PAY. tests/r455.spec.js was three
   tests (4.6 s of body) and is now ONE — all three claims read the same loaded state, so `loadEvents`
   ran three times for one render — and its first viewport measurement is taken at whatever width the
   page already has instead of re-asserting the default one. 3,800 / 2,524 / 2,983 ms over three runs,
   upper bound entered as 4. No fixed sleeps: every wait is on the condition it stands for (#R399). */
/* ⚠⚠ (#R466) THE CORE CEILING MOVED, BY THE MEASURED AMOUNT — 29 -> 30. Saying it here as well as
   in the ledger because this file's own message is «never raise it»; #R388 (36 -> 40), #R424
   (30 -> 35), #R428 (28 -> 30) and #R455 (28 -> 29) are the precedents for saying so plainly. The
   five always-on suites did not move (monitors 10, smoke 8, security 4, internal-qa 2, r157 1 = 25);
   the sixth is `currentRoundSpec()`, and this round's is one second dearer than #R455's was.
   ⚠ AND IT WAS PAID OUT OF THE SPEC FIRST. The first draft compared the dialog against a SECOND
   BOOT in the new language — which is what «reload and it is translated» literally means — and cost
   a whole extra start-up. It asks the cheaper question instead, and the cheaper question is also the
   truer one: **re-opening Settings must not change a single character.** That is the defect's own
   definition (everything here is painted on open, and only on open), it needs one boot, and it
   catches a control added this way in a future round without naming it. Three language switches
   became two by hanging the «half-finished edits survive» claim on the switch back to English that
   the shared page needs anyway: 7.1 s -> 4.1 / 3.8 / 2.8 s over three runs, entered at the upper
   bound, 5. A saving elsewhere was not looked for — #R455 measured this table under-charging by
   69 s on tests/smoke.spec.js alone, and a table that under-charges is not one to take a saving
   from. */
/* ⚠⚠ (#R494) THE CORE CEILING FELL — 30 -> 28 — AND THE FALL IS NOT THIS ROUND'S SAVING. It is the
   shape #R416, #R435 and #R439 each recorded: tests/r494.spec.js is `currentRoundSpec()` now, so
   tests/r466.spec.js loses that free pass and, at 5 s against CORE_MAX_S = 1, leaves the gate. The
   gate is the five always-on suites plus this round's spec — smoke 8, monitors 10, security 4,
   internal-qa 2, r157 1, r494 3 = 28 — measured, not chosen. The ceiling follows the floor down
   whoever made it true, and this round claims none of it. */
/* ⚠⚠ (#R530) THE CORE CEILING MOVED, BY THE MEASURED AMOUNT — 28 -> 35. Saying it here as well as
   in the ledger because this file's own message is «never raise it»; #R388 (36 -> 40), #R424
   (30 -> 35), #R428 (28 -> 30), #R455 (28 -> 29) and #R466 (29 -> 30) are the precedents for saying
   so plainly. ⚠ AND THE GATE IS SEVEN FILES NOW, NOT SIX. #R494's arithmetic (smoke 8, monitors 10,
   security 4, internal-qa 2, r157 1, round 3 = 28) did not include tests/r510.spec.js, which is
   entered at exactly 1 and so passes `!(d[n] > CORE_MAX_S)` — the always-on floor is 26, not 25, and
   has been since #R510. 26 + this round's 9 = 35.
   ⚠ AND IT WAS PAID OUT OF THE SPEC FIRST, AS FAR AS THE SPEC COULD PAY. tests/r530.spec.js began as
   FOUR tests — now / 1900 / the switch / the return — each of which travelled the clock and therefore
   each of which waited for the same 6.5 MB bundle to resolve. Measured that way: 59.8 s of test body.
   All four claims read one travel, so it is ONE test, and every fixed `settle()` became a wait on the
   condition it stands for (#R399). Measured after: 6.6 / 7.0 / 8.1 / 7.5 s over four consecutive runs
   on a quiet machine, upper bound entered as 9.
   ⚠ THE SPREAD IS WORTH THE NEXT ROUND'S ATTENTION: the same spec measured 11.3-19.0 s in four runs
   taken while this machine was loaded (wall 43-59 s against 11-18 s quiet). The entry follows #R455's
   convention — the upper bound of a consecutive batch on a quiet machine — and not the loaded
   outliers, which are a property of the machine rather than of the spec.
   ⚠ A SAVING ELSEWHERE WAS NOT CLAIMED, for #R322/#R455's reason: that batch also re-measured the
   always-on five and found this table UNDER-charging (tests/smoke.spec.js at 77 s against an entry of
   8), and a table that under-charges is not one a round may take a saving out of. */
/* ⚠ (#R545) THE CORE CEILING FELL, 35 -> 31, AND THE FALL IS NOT A SAVING THIS ROUND MADE. The gate
   is seven files, and one of the seven is whichever spec `currentRoundSpec()` names; this round's
   costs 5 where #R530's cost 9, so the floor dropped by 4 on its own. It is recorded as a fall
   because the rule here is that the ceiling follows the floor DOWN (#R494 took 30 -> 28 for exactly
   this reason) — a ceiling left at the height of the most expensive round stops measuring anything.
   ⚠ AND THE NEW SPEC IS IN THE GATE ONLY BECAUSE OF ITS NAME: its entry is 5, well over
   CORE_MAX_S = 1, so it stands here as the current round's spec and nothing else. It is named
   tests/r545.spec.js rather than tests/r545-correlate.spec.js precisely so that it does —
   `currentRoundSpec()` matches /^r(\d+)$/, and a regression test that only runs at night does not
   guard the push it was written for. */
/* ⚠⚠ (#R550) THE CORE CEILING MOVED, BY THE MEASURED AMOUNT — 31 -> 38. Saying it here as well as
   in the ledger because this file's own message is «never raise it»; #R388 (36 -> 40), #R424
   (30 -> 35), #R428 (28 -> 30), #R455 (28 -> 29) and #R466 (29 -> 30) are the precedents for saying
   so plainly. The six always-on entries did not move (monitors 10, smoke 8, security 4, internal-qa 2,
   r157 1, r510 1 = 26); the seventh is `currentRoundSpec()`, and this round's spec has to move the
   MASTER CLOCK, which is the one thing a night-lights spec cannot avoid doing — measured on this
   build, a single `IntMapTime.setYear` costs ~1.5 s of app-wide time travel (borders, countries,
   admin-1 and the era rasters all rebuild), and the claims need six of them.
   ⚠ AND IT WAS PAID OUT OF THE SPEC TWICE BEFORE IT WAS PAID OUT OF THE CEILING.
     · The first draft read Atlas' state sentence IN THE BROWSER, which means loading the 1 MB Atlas
       kernel: body 19.2 / 24.6 / 29.3 s over three runs. The same claim is now made by RUNNING
       js/atlas-state.js in Node (tests/night-lights-checks.test.mjs #R550 ⑦b/⑦c, on the harness
       tests/atlas-state-checks.test.mjs (#R534) established) — a STRONGER check, because it evaluates the provider
       as well as the renderer, at no browser cost at all.
     · The second draft WAITED FOR NASA. Body 12.6 / 20.7 / 39.3 s, and back-to-back runs made GIBS
       answer 429 Too Many Requests, so the spec failed on the service's mood rather than on this
       product. The tile requests are intercepted now: the claim is «which year did it ASK for»,
       which is a fact about the REQUEST, so the response was never part of it.
     · Two clock moves that restated a claim already made were removed (8 -> 6).
     · AND THE FOURTH DRAFT IS THE FAST ONE. Two full `npm test` runs found the spec red once, on the
       claim «crossing into the other epoch asks for it»: it SAMPLED the intercepted requests after a
       fixed 500 ms instead of WAITING for the one it asserts (#R399's rule). The product was right
       both times — the `waitForFunction` above it had already proved the source pointed at the new
       epoch — so what was being measured was «did the network move within half a second», which is
       not the claim. `expect.poll` returns the moment the request arrives, which is both correct and
       cheaper than always paying the sleep.
   Measured after all four: 9.7 / 10.5 / 11.4 s over three runs; entered at the upper bound, 12.
   ⚠ A SAVING ELSEWHERE WAS NOT LOOKED FOR, for #R455's reason and #R466's precedent: that round
   measured this table UNDER-charging (smoke 77.2 s against an entry of 8), and a table that
   under-charges is not a table a round may take a saving out of. */
/* ══ THE CORE CEILING NOW GOVERNS THE FIXED GATE ONLY — AND THE DIFF HALF HAS NO CEILING, ON PURPOSE ══
   The core tier used to be the fixed gate plus ONE spec, `currentRoundSpec()`, and this ceiling was
   paid for both (38 s over 7 files, #R550 — the seventh was that spec). MEASURED 2026-09-25:
   `currentRoundSpec()` had matched nothing since r668 (#R674 gave every spec a subject, and it only
   read bare `rNNN`), so the «round's own spec» in this budget was r668's for a hundred rounds.
   scripts/tiers.mjs now puts EVERY spec a change added or edited in front of its PR (from the diff),
   which is a set whose size is the change's, not the gate's. So:
     · BUDGET_S is the FIXED gate — the always-on suites and every spec under the price — measured
       with no diff (`isDeep` is the fixed classification): 26 s over 6 files (monitors 10, smoke 8,
       security 4, internal-qa 2, r157 1, r510 1). The ceiling follows that floor down 38 → 26; it
       is what every branch pays, and it may still only go down.
     · THE DIFF HALF HAS NO CEILING HERE, and that is a decision, not an omission. A ceiling on it
       would be a limit on how many of its own specs a change may run before it merges — a gate
       that makes the RIGHT work fail first is exactly what .agents/rules/one-pass-or-a-reason.md §3
       forbids («上限を下げて塞がない»). It is not unbounded: every spec is charged to
       TOTAL_BUDGET_S below whichever tier runs it, and a touched spec that is expensive runs once
       in front of its PR and then goes back to the nightly by itself. */
/* (monitors-retire, 2026-10-04) tests/monitors.spec.js went with the feature it tested, and with it
   its entry of 10 s: the fixed gate is 16 s over 5 files (smoke 8, security 4, internal-qa 2, r157 1,
   r510 1), and the ceiling follows that floor down 26 → 16. Nothing else moved. */
const BUDGET_S = 17;                    /* fixed core: 0.3 min — measured 16 s over 5 files (2026-10-04); +1 s plainly, by its own measured amount (2026-11-27): tests/atlas-float-text-glow.spec.js (one boot, both themes, 0.5 + 0.7 s of test body, entered 1) joined the gate at its price — it is the only check that reads the floating card's COMPUTED glow, plates and bubble, and a node check cannot (no layout, no cascade). The TOTAL ceiling did not move. */
/* ⚠⚠ (#R410) THE TOTAL CEILING MOVED AGAIN, BY THE MEASURED AMOUNT — 4,536 -> 4,595 (+59 s).
   Saying it here as well as in the ledger because this file's own message is «never raise it»;
   #R388 (core) and #R405 (total, +7) are the precedents for saying so plainly. The round adds the
   two browser checks for the era-label defect and pays 8 s of it; the entry below records the eight
   files measured looking for the rest and why none of them could be claimed. */
/* ⚠⚠ (#R451) THE TOTAL CEILING MOVED, BY THE MEASURED AMOUNT — 4,618 -> 4,620 (+2 s). Saying it
   here as well as in the ledger because this file's own message is «never raise it»; #R410 (total,
   +59) and #R405 (total, +7) are the precedents for saying so plainly.
   ⚠ AND NO NEW SPEC FILE WAS ADDED. The round's browser-only claim — that the tab row is 0×0 while
   something is being read, that the reading surface's own route to Atlas is on screen and hittable
   in its place, and that pressing it lands on Atlas with the article still the subject — is about
   the SAME surface, the SAME fixture and the SAME boot as tests/r435.spec.js, so it went in there.
   That is this file's stated purpose («it forces consolidation instead of accumulation») taken at
   its word: a separate tests/r451.spec.js would have paid for a second app boot to assert the next
   thing about the state the first one had already reached.
     · MEASURED, serial, one worker, server already up, the test passing, on this machine:
       4.259 s before the additions and 5.534 s after — a marginal 1.275 s.
     · CALIBRATED the way #R402 did rather than copied: the committed entry for this file is 5
       against that same 4.259 s local, so a local second is ≈ 1.17 table-seconds here; 1.275 s
       is ≈ 1.5. ENTERED AS 2, the conservative end, and the entry below goes 5 -> 7 so the sum
       and the ceiling still meet exactly. */
/* ⚠⚠ (#R455) THE TOTAL CEILING MOVED AGAIN, BY THE MEASURED AMOUNT — 4,620 -> 4,624 (+4 s), AND IT
   IS STACKED ON #R451's NUMBER RATHER THAN ON THE ONE THIS ROUND STARTED FROM. Both rounds were in
   flight at once; the rebase put #R451's 4,620 under this one, and the round's own +4 goes on top of
   whatever is there when it lands — not on the 4,618 it was measured against. Saying so plainly
   because this file's message is «never raise it»; #R388 / #R405 / #R410 / #R424 / #R428 / #R435 /
   #R451 are the precedents. The +4 is tests/r455.spec.js, a spec that did not exist before. */
/* ⚠⚠ (#R466) THE TOTAL CEILING MOVED AGAIN, BY THE MEASURED AMOUNT — 4,624 -> 4,629 (+5 s). Saying
   so plainly because this file's message is «never raise it»; #R388 / #R405 / #R410 / #R424 /
   #R428 / #R435 / #R451 / #R455 are the precedents. The +5 is tests/r466.spec.js, a spec that did
   not exist before — 4.1 / 3.8 / 2.8 s over three runs, entered at the upper bound. Nothing left
   the suite, so the total carries the whole of it; tests/r455.spec.js merely moves from the gate to
   the nightly tier (`currentRoundSpec()` demotes it), which relieves BUDGET_S and not this. */
/* ⚠⚠ (#R474) THE TOTAL CEILING MOVED AGAIN, BY THE MEASURED AMOUNT — 4,629 -> 4,630 (+1 s). Saying
   so plainly because this file's message is «never raise it»; #R388 / #R405 / #R410 / #R424 /
   #R428 / #R435 / #R451 / #R455 / #R466 are the precedents.
   ⚠ AND NO NEW SPEC FILE WAS ADDED, for the reason #R451 gives: the round's browser-only claim —
   that the favourites heading draws exactly ONE star in every one of the nine languages — needs a
   booted app and a switch through every language, and tests/r251-langs.spec.js ALREADY DOES BOTH.
   Written as its own file it measured 10.9 s (nine switches at ~1.1 s each; the switching IS the
   cost) against a core tier with about five seconds in it — so a separate spec would have paid for
   a second boot and eight more switches to read one heading the existing walk already renders.
     · MEASURED, serial, one worker, server already up, the test passing, on this machine:
       33.98 s before the addition, 30.04 / 34.75 s after — the marginal is INSIDE the run-to-run
       spread, so it is not claimed from that pair. The added work was timed directly instead
       (starring one layer 0.38 s + nine textContent reads) at ≈ 0.5 s.
     · CALIBRATED the way #R451 did: the committed entry for this file is 66 against 33.98 s local,
       so a local second is ≈ 1.94 table-seconds here; 0.5 s is ≈ 1. ENTERED AS 1, and the entry
       below goes 66 -> 67 so the sum and the ceiling still meet exactly. */
/* ⚠⚠ (#R493) THE TOTAL CEILING MOVED, BY THE MEASURED AMOUNT — 4,630 -> 4,632 (+2 s). Saying it
   here as well as in the ledger because this file's own message is «never raise it»; #R451 (total,
   +2), #R410 (+59) and #R405 (+7) are the precedents for saying so plainly.
   ⚠ AND THE SPEC COULD NOT RIDE AN EXISTING FILE, WHICH IS THE FIRST THING THIS FILE ASKS. What it
   asserts is that the JPEG `view.inspect` hands to a vision model has COLOUR IN IT — that the WebGL
   read did not return an undrawn buffer. That claim needs a compositing browser and nothing else in
   the suite reads pixels back out of a capture; the node checks drive the whole ledger against a
   fake renderer, which is exactly the thing that cannot answer this one question. Measured, in the
   junit the run wrote: testcase time 1.594 s (the 93 s wall clock is the webServer build, which
   every spec shares). ENTERED AS 2 in tests/durations.json, and the ceiling moves by that 2. */
/* ⚠⚠ (#R494) …AND AGAIN, BY ITS OWN MEASURED AMOUNT — 4,632 -> 4,635 (+3 s). #R405, #R410, #R416,
   #R424, #R428, #R435, #R439, #R455 and #R493 are the precedents for saying so plainly rather than
   quietly. ⚠ THE CORE CEILING FELL WITH IT, 30 -> 28, and that fall is not this round's saving
   either — see the note beside BUDGET_S. */
/* ⚠⚠ (#R508) THE TOTAL CEILING MOVED, BY THE MEASURED AMOUNT — 4,635 -> 4,638 (+3 s). Saying it
   here as well as in the ledger because this file's own message is «never raise it»; #R405 (+7),
   #R410 (+59), #R451 (+2), #R455 (+4), #R466 (+5), #R493 (+2) and #R494 (+3) are the precedents
   for saying so plainly rather than quietly.
   ⚠ AND THE SPEC COULD NOT RIDE AN EXISTING FILE, WHICH IS THE FIRST THING THIS FILE ASKS. What it
   asserts is the z-index two stacked DIALOGS resolve to after a wheel event — Settings open, Terms
   opened from its footer, the reader scrolling the terms text. Nothing else in the suite opens two
   overlays at once (that is precisely why the defect survived five rounds of `.im-front` work), and
   the node checks cannot answer it at all: no source file holds the number that was wrong.
     · MEASURED, five consecutive runs, server already up, all five green, testcase time summed:
       1.193 / 0.660 / 0.706 / 0.935 / 1.397 s — median 0.935.
     · CALIBRATED the way #R451 and #R474 did rather than copied: tests/r494.spec.js measured 1.270
       and 2.126 s in the same two sessions against a committed entry of 3, i.e. a local second is
       worth 1.4–2.4 table-seconds here and the coefficient itself swings by 1.7×. ENTERED AS 3 —
       the conservative end of a spec that costs LESS THAN HALF of r494's local time.
   ⚠ THE CORE CEILING DID NOT MOVE. The gate is the same six files: smoke 8, monitors 10, security 4,
   internal-qa 2, r157 1, and `currentRoundSpec()` — which is tests/r508.spec.js now, at 3, exactly
   what tests/r494.spec.js carried on its way out. 28 either way. */
/* ⚠ (#R510) THE TOTAL CEILING MOVED BY THE MEASURED AMOUNT — 1 SECOND (4,638 -> 4,639) — for
   tests/r510.spec.js, the ship layer's gate half: switch the layer on WITHOUT a key, see the relay
   asked for the viewport box and its answer drawn, and no toast. The relay is routed (a canned wire
   body), so a push cannot go red because a feed had a bad afternoon; the relay ITSELF is exercised by
   tests/layer-ais-ships-checks.test.mjs #R510 ⑨⑩⑪ with its upstreams stubbed. Measured the way #R405/#R416 measured
   theirs — warm server, one worker, worker-scoped page, the reporter's own test-body duration —
   756 ms, entered as 1. The core ceiling did not move: this file replaces tests/r508.spec.js as
   `currentRoundSpec()` (3 -> 1) and the gate is 26 s of entries against BUDGET_S = 28, so the core
   ceiling could follow the floor down by 2 — not claimed here, because r508 leaving the gate is the
   price rule's doing and not this round's saving (#R416's shape). Not paid out of a stale-high entry,
   for #R405's reason: none has been measured that this round may take from. */
/* ⚠⚠ (#R530) THE TOTAL CEILING MOVED, BY THE MEASURED AMOUNT — 4,639 -> 4,648 (+9 s). Saying it here
   as well as in the ledger because this file's own message is «never raise it»; #R410 (total, +59),
   #R451 (total, +2) and #R405 (total, +7) are the precedents for saying so plainly.
   ⚠ THE TABLE HAD ZERO HEADROOM: the sum WITHOUT tests/r530.spec.js is 4,639 exactly, so whatever
   this round's browser check costs is the whole of the overrun. The round adds one spec because the
   defect it fixes is only visible in a renderer — `ref-admin1` read no clock, and its `visibility`
   was correctly 'visible' the whole time it was wrong, so nothing a Node check can read distinguishes
   the broken build from the fixed one. The +9 is that spec, paid down from 59.8 s first (see the core
   note above). */
/* ⚠⚠ (#R545) THE TOTAL CEILING MOVED, BY THE MEASURED AMOUNT — 4,648 -> 4,653 (+5). Saying it here
   as well as in the ledger because this file's own message is «never raise it»; #R405 (+7), #R410
   (+59), #R451 (+2), #R455 (+4), #R466 (+5), #R493 (+2), #R494 (+3) and #R508 (+3) are the
   precedents for saying so plainly rather than quietly.
   ⚠ AND THE SPEC COULD NOT RIDE AN EXISTING FILE. What it asserts is that a REJECTED country-data
   load reaches an honest answer — the panel says it failed instead of reading «Loading country
   data…» for ever, and the residual map shows its pill instead of stopping silently behind a dialog
   it already closed. That needs a browser and a loader that can be made to fail at its seam; the
   node checks cannot see it at all, because the defect is not in any value a source file holds — it
   is a promise with no rejection arm.
     · MEASURED, five consecutive runs, server already up, all five green (3/3 each), testcase time
       summed: 3.231 / 3.609 / 2.766 / 3.331 / 3.430 s — median 3.331, max 3.609.
     · CALIBRATED the way #R451, #R474 and #R508 did rather than copied. Two committed entries were
       re-measured in the SAME session: tests/r494.spec.js (entry 3) at median 1.853 s → 1.62 table-
       seconds per local second, and tests/r508.spec.js (entry 3) at median 1.222 s → 2.46. They
       disagree by half again, and the 2.46 is the weaker anchor: #R508's own note says it chose 3
       for a file costing «less than half» of r494's, i.e. that entry already carries a conservative
       +1, and dividing by it counts the same padding twice. A third, independent check settles it —
       tests/r530.spec.js (entry 9) measured 7.149 s here against the 6.6/7.0/8.1/7.5 s #R530
       recorded on a quiet machine, so this machine is not slower than the one that wrote these
       entries and the gap between local and table seconds is ROUNDING, not hardware.
       1.62 × 3.331 = 5.39; ceil(max) = 4. ENTERED AS 5 — the ceiling of the batch plus the same
       one-second margin #R494 and #R508 added at this spot. */
/* ⚠⚠ (#R531) THE TOTAL CEILING MOVED, BY THE MEASURED AMOUNT — 4,665 -> 4,669 (+4 s). Saying it here
   as well as in the ledger because this file's own message is «never raise it»; #R410, #R451, #R405,
   #R530 and #R545 are the precedents for saying so plainly. tests/r531.spec.js is the gate half of
   «the historical border is not drawn out at sea» — the marks in data/border-coast.js are re-derived
   exhaustively by tests/history-border-coast-checks.test.mjs (#R531), and the one thing that cannot be asked of a file is
   whether those marks REACH the layer; before this round nothing measured whether `imtb-line` had any
   geometry at all, so an empty line source was green. Measured the way #R405/#R416/#R510 measured
   theirs — warm server, one worker, the reporter's own test-body durations — 3.44 s + 0.55 s, entered
   as 4. The CORE ceiling did not move: at 4 s against CORE_MAX_S this file does not stand in the gate.
   Not paid out of a stale-high entry (#R405: none has been measured that this round may take from). */
/* ⚠⚠ (#R564) THE TOTAL CEILING MOVED AGAIN, BY THE MEASURED AMOUNT — 4,669 -> 4,695 (+26 s), and the
   entry it went into is tests/r530.spec.js: 9 -> 35. Written out because this file's own message is
   «never raise it», and the precedents for saying so plainly are #R410, #R451, #R405, #R530, #R545
   and #R531 immediately above.
   MEASURED the way those measured theirs — warm server, one worker, the reporter's own test-body
   duration, three runs on one machine: the file as it stood ran 11.6 s (its ledger entry said 9, so
   the ledger was 2.6 s optimistic before this round touched it); with the three #R564 assertions
   appended it ran 72.8 s; with the deeper tier waited on as a SOURCE rather than as paint, and the
   click moved ahead of the zoom so the camera never has to come back, 34.3 s. ENTERED AS 35 — the
   ceiling of the measurement plus the one-second margin #R494/#R508/#R531 add at this spot.
   WHAT THE 26 s BUYS is the half no file can be asked: (1) that the border/coast marks REACH the
   subdivision layer — #R531 bought exactly this for the country line, for 4 s, and #R564 found the
   subdivisions had never been marked at all; (2) that the 10.2 MB deeper tier is NOT fetched at a zoom
   where it is not drawn — a claim about the reader's bytes that only a camera can make; (3) that
   clicking an era subdivision highlights the RECORD's polygon rather than today's namesake, which is
   the defect the round was reported for. Nothing was paid out of a stale-high entry: none has been
   measured that this round may take from (#R405's rule). */
/* ⚠ (#R575) THE TOTAL CEILING MOVED BY THE MEASURED AMOUNT — 4,695 -> 4,700 (+5 s) — for
   tests/r575.spec.js, the pandemic simulator's browser half. The arithmetic moved to
   js/pandemic-model.js this round and 13 node checks measure it there, so this spec asserts only
   what node cannot see at all: that the module is actually imported by the running app, that a map
   click reaches the engine, that the day advances, and that the dots and the HUD name the SAME two
   populations (the old code drew E+I and printed «Infected = I»).
     · MEASURED the way #R510 and #R530 measured theirs — warm server, one worker, worker-scoped
       page, the reporter's own test-body duration: 3.167 s.
     · ENTERED AS 5, the conservative end of #R508's calibration (a local second has been worth
       1.4–2.4 table-seconds on this machine).
   ⚠ THE CORE CEILING DID NOT MOVE and could follow the floor down: the gate is 28 s of entries
   against BUDGET_S = 38. Not claimed here — the headroom is tests/r564.spec.js leaving the gate as
   `currentRoundSpec()` passes to this file, which is the price rule's doing and not this round's
   saving (#R510's shape). */
/* == (#R604) THE TOTAL CEILING MOVED, BY THE MEASURED AMOUNT - 4,716 -> 4,841 (+125 s), and the entry
   it went into is the same one #R564 last moved: tests/r530.spec.js 35 -> 160. Written out plainly
   because this file's own message is "never raise it"; #R405 (+7), #R410 (+59), #R451 (+2),
   #R455 (+4), #R466 (+5), #R493 (+2), #R494 (+3), #R508 (+3), #R530 (+9), #R531 (+4), #R545 (+5)
   and #R564 (+26) are the precedents for saying so rather than hiding it.

   WHAT THE SPEC NOW HAS TO DO. #R604 moved the era subdivision LINE off the bundle and onto
   OpenHistoricalMap's own vector tiles, and moved the clock's floor from 1850 to year 1. Neither
   claim is visible to a Node check: "the tiles are the supply", "the tile line carries more vertices
   in view than the bundle's", "the bundle's coarse line is NOT painting beside it" and "a date in
   1500 draws boundaries and names" are all statements about what a renderer has on screen, and the
   first three are exactly the shape #R530 wrote this spec for - a build with the defect has the
   correct `visibility` throughout. The spec also now waits on a NETWORK it did not use before.

   WHY IT IS NOT A SECOND FILE. It rides tests/r530.spec.js because every one of those assertions is
   read out of the SAME journey the file already makes (Now -> 1900 -> switch -> back), and a second
   spec would pay for the boot and the 9 MB first-tier bundle again. That is the consolidation this
   ceiling exists to force, and it is why the entry grew instead of the file count.

   WHAT WAS TAKEN OUT FIRST, so the +125 is what is left rather than the whole bill:
     · the click block scanned the canvas on an 8 px grid, one queryRenderedFeatures per point - up
       to ~14,000 calls, and it paid all of them on any run where the first label sat bottom-right.
       It now asks the layer for its rendered features once and projects them, confirming with ONE
       point query per candidate that the click really lands on that label.
     · the deep-tier block waited for data/hist-admin2.js to RESOLVE (15.5 MB since this round).
       #R564's promise is that the camera triggers the fetch, not that it finishes inside a test, so
       it now waits for the REQUEST and for the deep tile line to paint. A test whose duration is set
       by the size of a record is a test that gets slower every time the record grows.
     · the fixed 1.5 s sleep after the click became a wait for the outline, which is both faster on a
       quick run and correct on a slow one (it was already failing at 4,679 units).
   Not paid out of a stale-high entry, for #R405's reason: none has been measured that this round may
   take from.

   MEASURED the way #R531/#R545 measured theirs - warm server, one worker, three consecutive green
   runs of the whole file, wall clock as the line reporter prints it: 150 s / 120 s / 108 s. The
   spread is the OHM tile host, which this file now depends on; 160 is ceil(max) plus the same
   one-second-class margin the entries above carry, taken at the top of the spread rather than the
   median because a network-bound spec that fails the budget on a slow day teaches people to re-run
   the gate rather than read it.
   The CORE ceiling did not move: at 160 s against CORE_MAX_S this file is nowhere near the gate. */
/* ⚠ (#R650) THE TOTAL MOVED BY THE MEASUREMENT, NOT BY THE SHORTFALL. tests/r650.spec.js is the
   WHO Disease Outbreak News layer's own spec, and it is the only thing that found either of that
   round's two real defects — years offered as disease names, and a layer that drew nothing because
   it had chained itself behind a live feed. Measured the way the entries above were: warm server,
   the reporter's own test-body durations over three consecutive runs (6.4 s / 7.5 s / 8.4 s),
   entered as 9. The CORE ceiling did NOT move: at 9 s against CORE_MAX_S = 10 this file stands in
   the gate, which is where a round's own spec belongs, and it is paid for at its own price rather
   than at the p75 an unmeasured file is charged. Not paid out of a stale-high entry (#R405: none
   has been measured this round that it may take from). */
/* ⚠ (#R736) THE TOTAL MOVED BY THE MEASUREMENT — 4,859 -> 4,880 (+21 s). Saying it here as well as in
   the ledger because this file's own message is «never raise it»; #R650 (+9), #R410 (+59) and #R451
   (+2) are the precedents for saying so plainly.
   tests/r736-atlas-multiprobe.spec.js holds the two defects the round measured on the live site, and
   both are browser-only: one is an ORDER inside `highlight()` (the era record has to be asked before a
   code the modern record lacks is rejected) and the other is a VALUE that has to move when a
   `setFeatureState` paint happens — neither is visible to a check that reads source, and neither can
   be evaluated in Node, because the function is inside the console's live closure over a rendered map.
   ⚠ AND IT WAS PAID OUT OF THE SPEC FIRST (#R550's rule). The first draft travelled to 1914, asserted,
   then travelled BACK to the live date to assert the modern half: two full app-wide clock moves.
   Running the modern half FIRST, while the map is still where it booted, removed one of them —
   measured 72.0 s -> 26.0 s / 50.7 s over two later runs on this machine, both tests passing, server up.
   ⚠ CALIBRATED, NOT COPIED (#R402's method): tests/r143.spec.js measured 22.1 s in the same conditions
   on this machine against a recorded entry of 9, so the SLOWER of the two runs is ≈ 20.6 table-seconds. ENTERED AS 21, at
   that upper bound (#R402's method is the upper bound, not the mean). Not paid out of a stale-high entry: the only entry measured this round is
   r143's, and it came out exactly at its entry (#R405: a round may only take from what it measured). */
/* ⚠⚠ (restored-layer-before-style) THE TOTAL CEILING MOVED, BY THE MEASURED AMOUNT — 4,882 -> 4,910 (+28 s).
   Saying it here as well as in the ledger because this file's own message is «never raise it»; #R410 …
   #R545 above are the precedents. The spec guards a production defect (restored layers left ticked and
   undrawn when the style was not yet parsed) over EVERY layer a link can carry, and it paid out of
   itself first: it began as two tests — the reported pair and the whole link — each paying two boots,
   and the pair is a subset of the link, so it is ONE test now (94 -> 70 s, the 70 measured at CPU ×4
   as the CI proxy: the CI run of the pair alone was 23.7 s against 14 s locally). The remaining 28 s
   is what the whole-link claim costs once. */
/* ⚠⚠ (deps-runtime-majors) THE TOTAL CEILING MOVED, BY THE MEASURED AMOUNT — 4,919 -> 4,936 (+17 s).
   tests/deps-runtime-majors.spec.js is the browser half of the supabase-js 2.117 update: the passkey
   controls the SDK brings to the surface must fail in a way the reader can act on, and a relying party
   the origin cannot use must take the button away. That needs the REAL `signInWithPasskey()` refused by
   the browser's own WebAuthn — nothing Node can evaluate — and a signed-in session for the list, which
   is a second boot (a different storage state), so the two cannot share one page.
   ⚠ CALIBRATED, NOT COPIED (#R402's method, upper bound): 9.0 s locally (6.99 + 2.01, one worker, server
   up); tests/r753-account-menu.spec.js measured 1.07 s in the same conditions against its entry of 2,
   i.e. ≈ 1.87 table-seconds per local second → 16.8. ENTERED AS 17. (tests/r168.spec.js in the same run
   gave 28.5 s against an entry of 8 — the ratio the other way; the upper bound is the one taken.) */
/* ⚠⚠ (maplibre-6-migration) THE TOTAL CEILING MOVED, BY THE MEASURED AMOUNT — 5,016 -> 5,080 (+64 s).
   tests/maplibre-6-migration.spec.js asks the RUNNING renderer the five things MapLibre 6 moved without
   an error (the camera's transform, isEasing, the worker file, the lifted projection, the globe band,
   the cockpit camera). None of them has a handle in Node: the camera is built by the Map constructor,
   which needs WebGL2, and the lifted projection's yardstick is the pixels MapLibre draws. It replaces
   source reads that could no longer run at all (5.24's dist/maplibre-gl-dev.js is gone), so it is new
   cost rather than moved cost. Paid out of itself first: one boot for all seven tests (serial, shared
   page), and the six lifted-point cases (MapLibre's own drawing, and our custom layer's) share it.
   ⚠ CALIBRATED, NOT COPIED (#R402's method, upper bound): 27.5 s of test time locally (one worker,
   server up); tests/r143.spec.js measured 3.92 s in the same run against its entry of 9 (×2.30) and
   tests/r753-account-menu.spec.js 1.98 s against 2 (×1.01). 27.5 × 2.30 = 63.3. ENTERED AS 64. */
/* ⚠⚠ (supporter-funnel) THE TOTAL CEILING MOVED, BY THE MEASURED AMOUNT — 5,205 -> 5,233 (+28 s).
   tests/supporter-funnel.spec.js asks the built page what a reader meets after being told today's Atlas
   questions are gone: one non-modal card that leaves the map pressable, a «Not now» that puts it to sleep
   on the device, the support panel's month line from the record (and «could not be loaded», not 0, when
   the record does not answer — every call answered in the spec, so the result does not depend on the
   migration being applied), and the Stripe link following the language. None of it has a handle in
   Node: the card's place over the map is elementFromPoint, the link is the page's own language switch.
   Paid out of itself first: it rides the worker's shared page (tests/helpers/app.js — no boot of its
   own), the reload test became a read of the device record (the rule is evaluated in the node checks),
   a third language switch was dropped, and «could not be read» is a 404 rather than a network failure
   (supabase-js retries a failed GET: 8.9 s -> 1.1 s for that one test).
   ⚠ CALIBRATED, NOT COPIED (#R402's method, upper bound): 7.9 s and 10.3 s locally in two runs (one
   worker, server up, IM_TIER=all); in the same runs tests/r143.spec.js measured 4.69 / 3.41 s against
   its entry of 9 (×1.92 / ×2.64) and tests/r753-account-menu.spec.js 2.73 / 1.84 s against 2. The
   upper bound is 10.3 × 2.64 = 27.2. ENTERED AS 28. The core ceiling did not move: 28 > CORE_MAX_S, so
   the spec leaves the fixed gate by itself and runs in front of its own PR and nightly. */
/* (suite-time-room) 5,249 is unchanged while the suite fell to 4,711 s — see the newest HISTORY row: the 538 s are
   the room the product specs arriving in parallel are paid from, and the gate's stale-ceiling rule (12 %) still binds. */
/* ⚠⚠ (atlas-controls-receipts) THE TOTAL CEILING MOVED, BY THE MEASURED AMOUNT — 5,250 -> 5,271 (+21 s), with the owner's approval (2026-11-28: choose
   the best answer rather than the rule). Said plainly because this file's message is «never raise it»; #R405 / #R410 / #R451 / #R455 / #R466 are the precedents.
   NO NEW SPEC FILE: the four browser claims (a reply's switch turns off what that turn drew through every painter; queued tab presses come back to the last
   confirmed state; a call reports the controls it drew; after each press the map shows that option's year and one colour per category) run on
   tests/board-compose.spec.js's boot and door, after its reload. A file of their own measured 27.2 s with a boot of its own; the room under 5,250 was 0.
   MEASURED, serial, one worker, server up, all passing, quiet machine (CPU 4 %): the three existing tests 14.9 s against their 19 table-seconds (×1.28), the
   four added 16.4 s → 21; board-compose 19 → 40. The fixed waits were replaced by polls first; what is left is the app's own work (Atlas turns through
   the executor, the first-level boundary index geo.shadeAreas joins to). The three checks that held 5,250 now hold 5,271. */
/* (atlas-entity-cards) …AND +6 s MORE, BY MEASUREMENT — 5,271 -> 5,277, under the same approval. The cards under a map answer add three browser claims
   (one card per place with its switches read back from the map; a long name wraps between words in a narrow panel; Isolate's mask is seen by the render
   witness) on the same boot, after the reload: measured 3.7 + 0.9 + 0.1 = 4.7 s local, ×1.28 (this file's calibration above) → 6; board-compose 40 → 46. */
const TOTAL_BUDGET_S = 5293;            /* — 4859 (main) + 21 (#R736: tests/r736-atlas-multiprobe.spec.js) + 2 (#R753: tests/r753-account-menu.spec.js) + 28 (restored-layer-before-style: tests/restored-layer-before-style.spec.js) + 9 (legend-stack-and-held-heal: tests/legend-stack-and-held-heal.spec.js — one boot, measured 7.3–11.9 s, median 8.4 s) + 17 (deps-runtime-majors: tests/deps-runtime-majors.spec.js) + 15 (ui-a11y-polish: tests/ui-a11y-polish.spec.js — measured 14.2 / 14.2 / 9.9 s) + 57 (cesium-koppen-and-boot-probe: tests/cesium-koppen-and-boot-probe-cesium.spec.js — one Cesium boot, measured 54.3 s and 57.0 s) + 8 (heal-waits-for-inflight: tests/heal-waits-for-inflight.spec.js — one boot, measured 8.0 / 8.1 s) + 64 (maplibre-6-migration: tests/maplibre-6-migration.spec.js — one boot for seven tests, 27.5 s local × 2.30 calibration) + 49 (cesium-globe-drag: tests/cesium-globe-drag-cesium.spec.js — one page, each engine once over two paths; the formula itself is held by the node check against MapLibre's own GlobeTransform. Measured 48.6 / 48.1 / 46.1 s, one worker) + 18 (history-prefetch-on-demand: tests/history-prefetch-on-demand.spec.js — its own boot, then a 12 s quiet window that IS the claim: the retired warm-up could start as late as the 4 s backstop plus the 6 s idle ceiling, so a shorter window passes on the old code. Measured 17.9 s) + 13 (map-a11y-structure: tests/map-a11y-structure.spec.js — ONE boot for four claims (the live region, the keyboard walk, the browser-resolved stacking order, the shortcut switch); measured 13.8 / 12.8 / 10.8 s, one worker) + 36 (atlas-live-stream: tests/atlas-live-stream.spec.js — ONE seeded-login boot for three streamed turns (the draft and the note while they are written, a stop mid-sentence, a stream that breaks before done); measured 36.3 / 33.5 s, one worker) + 9 (anonymous-usage-counts: tests/anonymous-usage-counts.spec.js — ONE boot for four claims (what the page would send is the declaration; Do Not Track and Global Privacy Control flipped at run time; the Settings switch; nothing beaconed from a local page); measured 8.6 / 10.6 / 8.5 s, one worker) + 28 (supporter-funnel: tests/supporter-funnel.spec.js — on the shared page, 10.3 s local × 2.64 calibration) + 16 (landing-showcase: tests/landing-showcase.spec.js — ONE seeded boot opens only the examples the record cannot answer for (a layer, first-level units, or a name the map relabels: 5 of 8); the three whose every claimed name is in force in the record on an exact date are asked of the record in tests/landing-showcase-checks.test.mjs ⑦ (scripts/landing.mjs recordNamesFor, derived, not listed). The landing, teacher and share pages and the phone widths boot no app. Measured 14.4 / 15.5 / 15.4 s of test body, one worker, local; upper bound entered as 16. A first draft that opened all ten examples measured 39.4 s and put the total over #R205's 5,250 — taken back out rather than raised) + 1 (then-now-card: tests/then-now-card.spec.js — ONE boot for the swipe, its link (the second page loads while the first makes the card), the two-instant card and a phone-width finger (the same page narrowed, touch emulation on); measured 9.6 s, entered 10; 8 s of it was the room already under the ceiling, and a first draft with a second boot for the phone measured 17.7 s and was folded into this one rather than raised. (spacetime-train) That room was spent by #1030's tests/curriculum-sales-kit.spec.js (7 s) before this landed, so the suite stood at 5,258 s; paid back without moving the ceiling — the polls in this spec and both fixed waits of tests/map-postcard.spec.js (1.2 s + 1.5 s) now ask every 100 ms until the claim holds, and the three entries were re-measured, one worker, three runs each, the slowest entered: then-now-card 6.1–6.4 s → 7, map-postcard 9.3–10.4 s → 11; place-dossier stays 13 — ten runs measured 7.0–15.6 s, the slow three waiting on the reverse geocoder of its place row, which this change did not add. The last 3 s came from the phone specs' fixed transition waits — tests/mobile-panels-reach.spec.js (twelve) and tests/mobile-next.spec.js (one) now wait until the element's box and scroll are the same on three consecutive frames with no finite animation moving it, so the reach is never judged mid-move, and they were measured five times each, the slowest entered: mobile-panels-reach 34.7–37.6 s → 38 (from 43), mobile-next 17.8–21.7 s → 22 (from 20; its card now also has the place-through-time section). The ceiling went back under #R205's 5,250: 5,251 → 5,250) */
/* ⚠ (#R402) NEITHER CEILING MOVED, AND THE SPEC THIS ROUND ADDED WAS PAID FOR OUT OF A STALE-HIGH
   ENTRY. Writing the arithmetic down because the entry it came out of is not the one it went into.
   tests/r402.spec.js is the BROWSER half of #R372's news-on-demand rule — the half its own addendum
   shows was missing: #R372 stopped the boot fetch correctly and the News tab then said
   「Loading articles...」 for ever, and PRODUCTION was the first detector (0 requests after the click,
   IntMapNewsEvents undefined). tests/news-feed-audit-checks.test.mjs #R372 ⑬⑮ hold the source shape; only a browser can hold
   「one click and the module is there, the list is events, and cards are drawn」.
     · MEASURED HERE, serial, one worker, server already up, both tests passing: 4.5 s + 3.6 s = 8.1 s.
       CALIBRATED THE WAY #R347 DID rather than copied: tests/r209.spec.js measured 21.2 s in the same
       conditions on this machine against a recorded entry of 10, so 8.1 s is ≈ 3.8 table-seconds.
       ENTERED AS 5 — a third more than the calibration, on the conservative side.
     · PAID OUT OF tests/r226-seismic.spec.js, 34 -> 29. MEASURED 21.1 s in that same run (one test,
       passing, nothing skipped). Even read as if this machine were CI — the least favourable reading,
       and the one #R322 insists on — the entry was 12.9 s high; the 5 s claimed is well inside that.
   ⚠ NOT USED FOR PAYMENT, for #R322's reason: the same run measured tests/r203.spec.js at 33.9 s
   against an entry of 32 and tests/r355-cables.spec.js at 21.7 s against 31 — one understated, one
   whose margin disappears under the local/CI ratio #R201 recorded. tests/r184-drone.spec.js measured
   28.6 s against 40, but ⑤ SKIPPED in that run, and #R384 declined a candidate for exactly that. */
/*
   ⚠ (#R353) VOLCANO INTELLIGENCE ADDED TWO SPECS AND THE SUITE STILL WENT DOWN, and both were paid
   for out of STALE-HIGH ENTRIES rather than out of the ceiling — the shape #R209 named and #R337
   and #R341 both re-named without touching. tests/r353.spec.js (+5 s) is the gate half: it opens
   the volcano card and switches the four colour modes with NOTHING answering on the network, so a
   push cannot go red because volcano.si.edu or USGS had a bad afternoon; the three claims that DO
   need those upstreams are tests/r353-live.spec.js (+6 s, deep).
     · tests/internal-qa.spec.js carried 22 s, a figure from before it shared the worker-scoped
       `app` fixture; it boots ONCE for three tests now and MEASURED 0.5 s (twice, serial, server
       already up). Set to 10 — twenty times the measurement — because a number measured HERE is
       not a number to write into a table CI schedules from.
     · tests/r184-routing.spec.js carried 40 s, and #R210 wrote down how that number was made:
       104 − 8×9.2 ≈ 30, «corrected to 40 on the conservative side». MEASURED in the deep tier,
       serial: 16.4 s over 8 passing tests. Set to 30 — #R210's own arithmetic, still nearly twice
       the measurement.
   ⚠ NOT USED FOR PAYMENT, and this is why single local numbers are not written straight into the
   table: the same core run that measured internal-qa at a fiftieth of its entry measured
   tests/smoke.spec.js at 66.5 s against an entry of 8. A ratchet fed by noise stops being a
   ratchet (#R322's rule), so monitors (14 -> 6) and security (9 -> 1.2) were left alone too.
   THE OLD NOTE FOR THIS LINE FOLLOWS: 5,035 was 5,089 (#R347) + 4 (#R352's spec) - 58 (#R352
                                           corrected tests/r185.spec.js: 274 s -> 216 s).
   ⚠ (#R352) THE CORRECTION IS THE DELETION OF A WAIT, NOT A FASTER MACHINE. #R341 replaced a
   `waitForFunction(..., 60000)` in r185 that EXPIRED on every run — its own note says "66 s of a
   green run asserting nothing" — and the test it guards now measures 8.1 s. An expired wall-clock
   wait costs the same on any machine, so 66 - 8.1 comes off the recorded figure with no assumption
   about where it was measured. Nothing else was claimed: the same file measures 88 s locally, but
   three control specs #R341 never touched measured 0.57x, 0.67x and 1.80x their recorded times, so
   a single local run cannot be compared with this table and was not used to set this number.
   ⚠ tests/r192.spec.js holds the same kind of stale figure (#R341 measured a 95 s skip there) and
   is deliberately NOT claimed here — a ceiling should only ever fall by what has been shown. */
/* ⚠⚠ (#R347) THE ONE CEILING THIS ROUND MOVED, AND IT MOVED BY THE MEASURED AMOUNT — 5 SECONDS.
   Saying so plainly, because this file's own message says «do not raise the ceiling».
   #R322, and #R341 after it, set TOTAL_BUDGET_S to EXACTLY the total measured, which leaves zero slack: after it,
   any round that adds a spec file at all is over, whatever the file costs. §51/§52 of this round's
   brief require browser acceptance tests for turn-by-turn navigation — a subsystem whose whole
   risk is «code that parses and has never run» — so «add no spec» was not available.
   WHAT WAS TAKEN OUT FIRST, so the 5 s is what is left after paying:
     · the spec no longer opens a second page (`app.freshPage()`): tests/r209.spec.js ① already
       asserts «not in the boot bundle» for every deferred module, and #R347 put both of its
       modules in that list, so it was a whole boot for a fact already covered;
     · the source-level half of that check moved to tests/geo-navigation-checks.test.mjs (#R347) ㋕ (Node, free);
     · six route requests to the public OSRM demo became one (the file is serial, the page is
       worker-scoped, so the first plan is reused — also politer to a server that asks for at
       most one request a second);
     · eight tests became seven: the nav-route structure is asserted inside the drive that has to
       build it anyway, not in a test of its own.
   Measured 14.3 s here against tests/r209.spec.js's 27.0 s under identical conditions; r209 is
   recorded as 10 s, so 5 s is that ratio. ⚠ The corpus is not this machine's wall clock — it must
   be calibrated, not copied, and a future round re-measuring on CI should correct it. */
const HISTORY = [
  ['2026-11-29 GIS attribute table', 5287, 'The existing GIS import now exercises scrolling, locating and editing the imported rows in the same browser. '
    + 'The five tests of gis-chain-audit took 25.427 / 23.232 / 21.604 s of reporter time on three consecutive single-worker Chromium runs, all passing. '
    + 'The whole file is charged 26 s in place of its earlier 10 s. The fixed core ceiling stays at 17 s.'],
  ['2026-10-08 atlas-product', 5250, "THE TOTAL CEILING DID NOT MOVE (5,250, #R205's line, which three node checks hold) AND 74 s WERE PAID BACK OUT OF TWO ENTRIES MEASURED HIGH. "
    + "tests/atlas-product.spec.js (+6) asks only what a browser can say — the journey's stretches are in the line layer's tiles, and the same call "
    + "again replaces them — at ONE instant; which polities a journey crosses is held over the shipped records in node (tests/atlas-product-checks ⑦). "
    + "Measured one worker, server up, IM_TIER=all, the reporter's test-body sum: 3.84 / 5.05 / 4.78 s, slowest entered as 6. "
    + "WHERE IT WAS NOT PAID FROM, AND WHY: the fixed waits of first-impression, marketing-next and hist-urban-population ARE their claims (a panel that "
    + "must not open, a card that must not appear, the audit's 4 s deferral); then-now-card and map-layer-system were red on this machine for other "
    + "reasons (a missing CShapes credit on the card; an overlay intercepting the year-book step) and were not measured for payment. "
    + "WHAT PAID: seven deep specs were screened once (body / wall, s, all passing): r530 123.4/130.5 vs 160, r175 26.2/56.1 vs 110, r196 81.5/83.4 vs 90, "
    + "r192 57.0/65.1 vs 87, form-control-names 113.7/116.0 vs 80 (understated), r170 63.5/68.4 vs 77, r186 86.4/105.7 vs 92 (understated). "
    + "The two furthest below their entries were run twice more: r175 wall 56.1 / 34.3 / 36.1 (body 26.2 / 25.0 / 26.6), r192 wall 65.1 / 47.3 / 57.8 "
    + "(body 57.0 / 41.3 / 50.0). Entered at the SLOWEST WALL reading, the conservative one #R355 used, not the body: r175 110 -> 57 (-53), "
    + "r192 87 -> 66 (-21). ⚠ ROOM: the suite now stands at 5,182 s under the unchanged 5,250 — 68 s of room, held for the product specs waiting on "
    + "this ceiling in their own PRs (hist-product 8, mobile-product 26, live-news-product 8, the press-research spec 15 = 57 s), not claimed here."],
  ['2026-10-03 suite-time-room', 5249, "THE SUITE FELL BY 538 s (87.5 -> 78.5 min) AND THE TOTAL CEILING WAS LEFT WHERE IT IS, on purpose: the room is for "
    + "the product specs arriving in parallel (about 5 min), and 538 s is inside this file's stale-ceiling slack (12 %). NOTHING WAS DELETED OR "
    + "LOOSENED: twelve deep spec files stopped booting the application once per test and share the worker's page (tests/helpers/app.js), "
    + "which gained three worker options — appUrl (r184-satellites boots '/?rafshim=1'), appEngine ('cesium' for r180/r181/r182/r184-cesium-fs) "
    + "and appView ('boot': reset to the projection and camera THIS page's boot showed, recorded at the first reset, because the named flat "
    + "view turned 9 Cesium claims and 3 MapLibre claims red that were written against a fresh boot). Tests whose subject is a boot, a "
    + "fresh profile, a reload or a per-test context option keep their own page; five more that were moved and measured red on the shared "
    + "page were put back (r180 ⑤, r182 ⑤ ⑥, r184-satellites ② ⑦) and r174 was put back whole. HOW EACH ENTRY WAS SET: the same specs "
    + "were run before and after on this machine (loaded by other sessions), the drop is summed over the MOVED tests only, one boot per "
    + "worker process is charged back (median of the measured per-test drop for tests whose shared body is under 2 s: 10.8 s MapLibre, "
    + "12.5 s Cesium), and the local seconds are priced into table seconds by min(entry / local, last night's CI / local) per file. "
    + "Per-file figures and the before/after table of every moved test: dev-notes/2026-10-03-suite-time-room.md."],
  ['2026-10-02 landing-showcase', 5249, "THE TOTAL CEILING MOVED BY THE MEASURED AMOUNT (+16 s, 5,233 -> 5,249) AND STAYS UNDER #R205's 5,250. "
    + "tests/landing-showcase.spec.js first opened every example map in the browser (39.4 s) and was cut, not paid for by raising: the examples "
    + "whose claims the record answers by itself (no layer, names only, an exact date) moved to node (tests/landing-showcase-checks.test.mjs ⑦), "
    + "and the static pages are checked without booting the app. The core ceiling did not move: 16 > CORE_MAX_S."],
  ['2026-09-25 process-without-round-numbers', 26, "THE CORE CEILING FOLLOWED THE FIXED GATE DOWN, 38 -> 26, AND THE TOTAL DID NOT MOVE. "
    + "The seventh core file, r668, was never a price-rule member: it stood in the gate as `currentRoundSpec()`, a rule that "
    + "had stopped matching anything newer at r668 (it read bare `rNNN` names, and #R674 made every name carry a subject). "
    + "That rule is gone; scripts/tiers.mjs now puts every spec a change added or edited in front of its PR, read from the "
    + "diff, and this ceiling measures what is left when there is no diff. The diff half deliberately has no ceiling of its "
    + "own (see the comment on BUDGET_S). No spec was deleted or re-tiered to make the number."],
  ['#R753', 4882, "THE TOTAL CEILING MOVED BY THE MEASURED AMOUNT (+2 s) AND THE CORE CEILING DID NOT MOVE. "
    + "Saying both plainly, because this file's own message is «never raise it» and #R405 / #R455 / #R588 / #R620 "
    + "are the precedents for saying so. THE FILE IS tests/r753-account-menu.spec.js, and what it buys is the half of the "
    + "account panel that had NEVER been tested: tests/r168.spec.js says in its own header that currentUser is out of reach "
    + "because the hermetic policy blocks Supabase and credentials do not belong in a test — true of the NETWORK, and not "
    + "true of the SESSION, since supabase-js answers getSession() out of localStorage. One session object with a future "
    + "expires_at opens the real openAccountMenu(), and every request it then makes is blocked exactly as intended. "
    + "THE 1 s IS THE SPEC'S OWN MEASUREMENT, taken the way #R455 / #R620 took theirs: warm server, one worker, the "
    + "reporter's own duration for the TEST BODY, summed over the file's six tests — 594 / 1,970 / 574 ms over three consecutive runs, entered at the upper bound, 2. "
    + "⚠ IT WAS MADE CHEAP FIRST, NOT ROUNDED DOWN: the first draft was SEVEN fixed sleeps (5,798 ms of body), and every "
    + "one became a wait on the condition it stood in for (#R399's rule), which is where the other 5.2 s went. "
    + "⚠ NO SAVING WAS CLAIMED ELSEWHERE, for #R455's reason: this table is known to UNDER-charge (that round measured "
    + "smoke at 77.2 s against an entry of 8), and a table that under-charges is not one a round may take a saving out of."],
  ['#R620', 4722, "THE TOTAL CEILING MOVED BY THE MEASURED AMOUNT (+6 s) AND THE CORE CEILING DID NOT MOVE. Saying both plainly, because this file's own message is «never raise it». ⚠ THE 6 s IS THE SPEC'S OWN MEASUREMENT, taken the way #R416 / #R435 / #R494 took theirs: warm server, one worker, worker-scoped page, the reporter's own duration for the TEST BODY, summed over the file's two tests — 5,749 / 4,744 / 5,623 ms over three consecutive runs, upper bound 5,749, entered at the conservative 6. ⚠ AT 6 s AGAINST CORE_MAX_S = 1 THE FILE DOES NOT STAND IN THE GATE, and that is the price rule working rather than a demotion asked for: what gates a push for this round is tests/r620-checks.test.mjs, fourteen node checks that LOAD AND RUN js/atlas-query.js (only the gazetteer rows and the language picker are stubbed — no collaborator that decides anything, per #R552). Two mutations measured red. ⚠ THE CORE CEILING WAS NOT RAISED AND NO SAVING WAS TAKEN OUT OF THE CORPUS: the spec entered core as UNMEASURED (charged p75 = 43 s) and put the gate 0.5 min over; measuring it — not re-tiering it, not trimming another entry — is what brought the gate back, which is the direction this file allows. ⚠ AND THE SPEC WAS MADE CHEAPER FIRST, then measured: its second test originally re-ran the reported query (population + distance-to-the-ocean over 140,396 rows) three more times to compare RESULT KEYS, and a result key is an identity, not a row count — the coastline measurement it was paying for proved nothing the first test had not already proved on real data. Dropping to a population-only condition there took the file from 1.5 to 1.3 min of wall. ⚠ WHAT THE SPEC BUYS is the one claim no source-shape gate can reach: the reported defect was the SAME 34 CITIES IN TWO TABLES, and the two tables differ, so a string comparison of rendered HTML (the guard js/atlas-console.js already had) passes them both. Only running the shipped dispatch door twice with different `show` and reading the `meta.resultKey` that comes back can tell whether the engine declared what it RESOLVED — and only the real 5.29 MB gazetteer can show that Baghdad and Tehran, which were absent from every answer this engine ever gave, are in it now."],
  ['#R588', 4716, "\u26a0\u26a0 THE TOTAL CEILING MOVED BY THE MEASURED AMOUNT \u2014 4,705 -> 4,716 (+11 s) \u2014 AND "
    + "THE CORE CEILING DID NOT MOVE AT ALL. Saying both plainly, because this file's own message is \u00abnever "
    + "raise it\u00bb and #R405 / #R416 / #R435 / #R455 / #R493 / #R494 are the precedents for saying so. CORE IS "
    + "MEASURED, NOT CHOSEN: the five always-on suites did not move (monitors 10, smoke 8, security 4, "
    + "internal-qa 2, r157 1 = 25) and the sixth is `currentRoundSpec()`, which this round is \u2014 "
    + "tests/r588.spec.js at 11 gives 36 against BUDGET_S = 38. \u26a0 THE 11 s IS THE SPEC'S OWN MEASUREMENT, "
    + "taken the way #R416 / #R428 / #R435 / #R439 / #R455 / #R494 took theirs: warm server, one worker, "
    + "worker-scoped page, the reporter's own duration for the TEST BODY, summed over the file's three tests "
    + "\u2014 10.2 / 8.9 / 6.4 s over three consecutive runs, upper bound 10.2, entered at the conservative 11. "
    + "\u26a0 AND IT WAS PAID OUT OF THE SPEC FIRST, TWICE. The first draft was SEVEN tests and 1.9 min of body: "
    + "every one of them re-ran `autoReset` and re-loaded the same era file to look at one render, and three of "
    + "them waited on fixed sleeps (1.6 s for a flight, 1.5 s for a frame). It is three tests now, every sleep is "
    + "a poll on the condition it was standing in for, and the press in \u2462 is RETRIED rather than slept before "
    + "\u2014 measured 1.5 s worked and 0.6 s did not, so a fixed wait there is a guess about a frame. The second "
    + "cut moved the attribution assertion out of \u2460 and into \u2461, which already loads a second polity: "
    + "\u2460 fell from 4.3\u20138.3 s to 3.3\u20135.3 s because it stopped fetching a second era file for a fact "
    + "another test was going to establish anyway. 13.3 s of upper bound became 10.2. \u26a0 AND A SAVING WAS "
    + "LOOKED FOR AND DECLINED, for the reason #R455 / #R494 recorded and this round did not re-litigate: this "
    + "corpus UNDER-charges (smoke measured 77 s against an entry of 8 in #R455), so claiming a second from "
    + "another entry is arithmetic rather than a saving, and #R322's rule forbids it. \u26a0 WHAT THE SPEC BUYS "
    + "IS THE ONE CLASS OF DEFECT THIS ROUND CANNOT REACH FROM NODE. tests/r588-checks.test.mjs (22 checks) "
    + "holds the data contract and proves js/elections.js names no country \u2014 both from source. Neither can "
    + "answer whether a PRESS on the map reaches the handler, which is exactly the shape #R552 measured one "
    + "round ago: a fix that was correct in every node check and did not run in the shipped browser, because "
    + "the checks bound their own copy of the wiring. So \u2460 reads the rendered source and asserts that EVERY "
    + "district the map drew carries a colour (a hole in a choropleth reads as \u00abnobody won here\u00bb), "
    + "\u2461 changes the country selector and asserts the camera followed AND that the credit line changed with "
    + "it \u2014 several of these licences make attribution the CONDITION of the right to redistribute \u2014 and "
    + "\u2462 presses the canvas at a point computed to be INSIDE a constituency and reads the popup that opens."],
  ['#R494', 4635, "⚠⚠ THE TOTAL CEILING MOVED BY THE MEASURED AMOUNT — 4,632 -> 4,635 (+3 s) — AND THE CORE CEILING FELL BY TWO (30 -> 28), WHICH IS NOT THIS ROUND'S SAVING. Saying both plainly, because this file's own message is «never raise it» and #R388 / #R405 / #R416 / #R424 / #R428 / #R435 / #R439 / #R455 are the precedents for saying so. THE CORE FALL IS THE SHAPE #R416 AND #R435 RECORDED: tests/r494.spec.js is `currentRoundSpec()`, so tests/r466.spec.js loses that free pass and, at 5 s against CORE_MAX_S = 1, leaves the gate — smoke 8, monitors 10, security 4, internal-qa 2, r157 1, r494 3 = 28, measured rather than chosen. ⚠ THE 3 s IS THE SPEC'S OWN MEASUREMENT, taken the way #R416 / #R428 / #R435 / #R439 / #R455 took theirs: warm server, one worker, worker-scoped page, the reporter's own duration for the TEST BODY, summed over the file's five tests — 1,049 / 1,173 / 1,480 / 2,192 ms over four consecutive runs, upper bound 2,192, entered at the conservative 3. The tool that writes this table (`shard-plan --update`, which rounds each testcase before summing) would have written 1 from every one of those four runs; 3 is deliberately the expensive reading. ⚠ AND A SAVING WAS LOOKED FOR, MEASURED, AND DECLINED — twice. tests/r159.spec.js, whose #1 this round could have deleted outright (it asserts on an mdMini STRING and needs no browser; tests/r494-checks ⑥ now holds the same rule in node), measures 0.031 s for that test and 6 s for the file against an entry of 5: the test is free and the FILE is stale-LOW, so deleting a test there would have bought nothing and claiming a second from the entry would have been arithmetic on a table that under-charges. That is the third measurement in this ledger agreeing with #R384, #R388, #R439 and #R455 that this corpus under-charges, and #R322's rule forbids taking a saving out of it. ⚠ AND IT WAS NOT PAID OUT OF THE SPEC EITHER — the spec is FIVE tests on ONE boot with no fixed sleeps, and the payload in #3 was already cut from 400 to 120 characters when that turned out not to be where the time was. ⚠ WHAT THE SPEC BUYS IS THE ONE CLAIM THIS ROUND MAKES THAT NO SOURCE-SHAPE GATE CAN REACH. #R232's defect was that a heading was spaced TWICE — its own margin plus the paragraph spacer the renderer emitted on each side of it, 2.05em + 1.5em — and #R232's fix was a POST-PASS that deleted the spacer element from the finished HTML. Its test asserted the TEXT OF THAT POST-PASS, which proves a regex is present and says nothing about the gap. #R494 deletes both the spacer and the post-pass: the gap is a `<p>`'s bottom margin against an `<h2>`'s top margin, and adjacent margins COLLAPSE. Only a browser can confirm that they did, and #1 does it by reading `getBoundingClientRect()` and asserting the gap is the MAX of the two margins and strictly less than their SUM — an assertion that fails if collapsing ever stops happening. The other four are the same kind: computed `list-style-type` and a measured indent for the nested list (a `<div>` with a `•` had no notion of either), the `white-space` and `scrollWidth` a Wrap toggle actually changes, and the six source cards that were being dropped silently by `slice(0,6)` now revealed by their chip."],
  ['#R493', 4632, "⚠⚠ THE TOTAL CEILING MOVED BY THE MEASURED AMOUNT — 4,630 -> 4,632 (+2 s) — AND THE CORE "
    + "CEILING DID NOT MOVE AT ALL. Saying both plainly, because this file's own message is «never raise it»; "
    + "#R451 (+2), #R410 (+59) and #R405 (+7) are the precedents. The round gives Atlas eyes (view.inspect): it "
    + "captures what the reader is looking at and attaches it to the next model call as an image. The whole "
    + "LEDGER — the record, the drop rule, the prompt block, the refusal — is driven end to end by "
    + "tests/r493-checks.test.mjs against a FAKE renderer, and that is precisely why one browser spec had to "
    + "exist: a fake renderer cannot answer whether the WebGL read returned an undrawn buffer. Measured in the "
    + "pane where it does (document.hidden): 0 requestAnimationFrame callbacks in 700 ms, no 'render' event, "
    + "628 of 628 sampled pixels (0,0,0) — a black rectangle a vision model describes as «a dark map». "
    + "tests/r493.spec.js reads the pixels back out and asserts there is colour in them. It could not ride an "
    + "existing spec: nothing else in the suite decodes a capture. MEASURED from the run's own junit: testcase "
    + "time 1.594 s (the 93 s wall clock is the shared webServer build). ENTERED AS 2. The core tier went "
    + "30 s -> 27 s on its own — currentRoundSpec() makes this round's spec the gate's and lets "
    + "tests/r466.spec.js (5 s) out."],
  ['#R455', 4622, "⚠⚠ THE CORE CEILING MOVED BY THE MEASURED AMOUNT — 28 -> 29 — AND THE TOTAL DID NOT MOVE AT ALL. Saying both plainly, because this file's own message is «never raise it» and #R388 / #R405 / #R416 / #R424 / #R428 / #R435 are the precedents for saying so. THE CORE FIGURE IS MEASURED, NOT CHOSEN: the five always-on suites did not move (monitors 10, smoke 8, security 4, internal-qa 2, r157 1 = 25) and the sixth is `currentRoundSpec()`, which this round is — tests/r455.spec.js at 4 against tests/r439.spec.js's 3. THE TOTAL MOVED BY THE SAME 4 SECONDS (4,618 -> 4,622), AND THE FIRST DRAFT OF THIS VERY ENTRY GOT THAT WRONG: it claimed the total was paid for by tests/r435.spec.js ceasing to be `currentRoundSpec()`, which is arithmetic about TIERS and the total is not about tiers — a spec that did not exist before is new work in the suite whichever half runs it. The gate said so on the next run and the number follows the gate. ⚠ THE 4 IS THE SPEC'S OWN MEASUREMENT, taken the way #R416 / #R428 / #R435 / #R439 took theirs: warm server, one worker, worker-scoped page, the reporter's own duration for the TEST BODY — 3,800 / 2,524 / 2,983 ms over three runs, upper bound 3,800, entered as 4. Calibration on the same machine in the same batch: tests/r435.spec.js 2.5 s against an entry of 5, tests/r416.spec.js 5.4 s against an entry of 5 — the two disagree by a factor of two, so the upper bound was entered raw rather than scaled by either (#R322's rule, #R424's refusal). ⚠ AND A SAVING WAS LOOKED FOR, MEASURED, AND DECLINED. The same batch measured every other core file: monitors 5.6 s against 10, security 1.6 s against 4, internal-qa 0.3 s against 2, r157 1.5 s against 1 — and tests/smoke.spec.js at 77.2 s AGAINST AN ENTRY OF 8. That is the third independent confirmation of what #R384, #R388 and #R439 recorded: this table UNDER-charges. Claiming 1 s from `monitors` while `smoke` is 69 s light is arithmetic, not a saving, and #R322's rule forbids it. Correcting the corpus belongs to a round that can re-measure it on CI. ⚠ AND IT WAS PAID OUT OF THE SPEC AS FAR AS THE SPEC COULD PAY. The first draft was THREE tests at 4.6 s of body, and what came out was not sleep (there is none) but REPETITION: all three claims read the same loaded state, so `loadEvents` — route stubs, the on-demand module, the tab, the search, and a wait for two rendered cards — ran three times to look at one render. It is one test now, and the first of its two viewport measurements is taken at whatever width the page already has instead of re-asserting the default. ⚠ WHAT THE SPEC BUYS: NOBODY HAD EVER READ THIS BUTTON'S TEXT. tests/r405 asserts `.ev-sources` exists and that clicking it opens the detail; tests/r435 asserts the reading surface it opens into. Both are spellings and behaviour. So 「3 sources」 could be the NAME of the button that opens an event — the defect this round was asked to fix — with every gate in the repository green. This spec reads the rendered string (plural and singular), checks the outlet tooltip and the detail still open, and measures that the longer name does not push the foot row sideways at 1280 px or at 375 px."],
  ['#R435', 4618, "⚠⚠ THE TOTAL CEILING MOVED BY THE MEASURED AMOUNT — 4,613 -> 4,618 — AND THE CORE CEILING FELL BY SEVEN (35 -> 28), WHICH IS NOT THIS ROUND'S SAVING. Saying both plainly, because this file's own message is «never raise it» and #R388 / #R405 / #R416 / #R428 are the precedents for saying it out loud. THE CORE FALL IS #R439's, THE SAME SHAPE #R416 RECORDED: tests/r439.spec.js is `currentRoundSpec()`, so tests/r424.spec.js loses that free pass and, at 10 s against CORE_MAX_S = 1, leaves the gate — smoke 8, monitors 10, security 4, internal-qa 2, r157 1, r439 3 = 28. The ceiling follows the floor down whoever made it true, and this round claims none of it: THIS ROUND ADDED NOTHING TO CORE AT ALL. tests/r435.spec.js is NOT the current round's spec (439 > 435, and the numbers are handed out by whichever session pushes first), so at 5 s it lands in the nightly tier by the same price rule. ⚠ WHAT GATES A PUSH FOR THIS ROUND IS THEREFORE tests/r435-checks.test.mjs, 7 node checks holding the structural half: the emitted classes against the stylesheet's rules, one entry and one exit for the reading surface, everything hidden on the way in restored on the way out, renderUI() showing one surface, setMode() leaving it, and the Atlas selection read off the DOM. Eight mutations were measured red. The browser spec holds what only a browser can answer and runs nightly. ⚠ THE 5 s IS THE SPEC'S OWN MEASUREMENT, taken the way #R416 and #R428 took theirs: warm server, one worker, worker-scoped page, the reporter's own duration for the TEST BODY — 4,060 / 4,309 / 3,858 / 2,947 ms over four runs, upper bound 4,309, entered as 5. The same method on the same machine measured tests/r416.spec.js at 3,853 ms against its entry of 5, so the method is not flattering this round's file. THE FIRST DRAFT COST 5,215 ms AND WHAT CAME OUT WAS FIXED SLEEP: 3.1 s of waitForTimeout standing in for a viewport change, a 460 ms sheet transition and three re-renders became waits on the conditions themselves. The spec now has none. ⚠ IT WAS NOT PAID OUT OF ANOTHER ENTRY, AND THE CANDIDATE WAS MEASURED BEFORE BEING DECLINED: tests/r170.spec.js has been named as stale-high since #R209 and never re-measured. Measured here, deep tier, one worker, ALL NINE TESTS PASSING AND NONE SKIPPED: 46.2 s of test body and 92.9 s of wall against an entry of 77. Under the body reading the entry is high; under the WALL reading — the one #R209, #R337 and #R355 actually used when they claimed savings — it is LOW. A table that gives two answers is not a table this round may take a saving out of (#R322's rule, and #R384's refusal of a candidate whose run contained a skip). ⚠ AND IT WAS NOT PAID OUT OF THE SPEC EITHER: tests/r435.spec.js is the only thing this round wrote that can see the reported defect at all. All three reports — an invisible back button, a design that floats, a panel that halves itself — live in computed style and layout. The CSS rules for the detail's back bar were written as descendants of `.ev-detail` while the bar is emitted as its SIBLING, so every rule was present, every class name was present, and `grep` found both; what was absent was the match. A source-shape gate cannot tell a rule that applies from one that does not, and on a phone the button was not mis-styled but OFF THE BOTTOM OF THE SCREEN (y=866 in a 780-px viewport)."],
  ['#R439', 4613, "⚠⚠ THE TOTAL CEILING MOVED BY THE MEASURED AMOUNT — 3 SECONDS (4,610 -> 4,613). Saying so plainly, because this file's own message says «do not raise the ceiling», and #R388, #R405, #R410 and #R416 are the precedents for saying it. ⚠ THE CORE CEILING DID NOT MOVE: THE CORE CEILING FOLLOWED THE TABLE, not this round: core is the five always-on suites plus this round's 3 s spec, and the figure is whatever those six now measure. ⚠ THE 3 s IS THE SPEC'S OWN MEASUREMENT, taken the way #R405 and #R416 took theirs: serial, one worker, worker-scoped page, the reporter's own duration for the test body — 2,527 / 2,743 / 1,504 ms over three runs, upper bound 3. ⚠ AND IT WAS NOT PAID OUT OF A STALE-HIGH ENTRY, because this repository has not found one: every candidate it has actually measured is stale in the OTHER direction — #R405 measured tests/r184-routing.spec.js at 264 s against an entry of 30 and tests/r157.spec.js at 8.3 s against 1; #R388 and #R384 measured tests/smoke.spec.js at 66-102 s against 8. A table that UNDER-charges is not a table a round may take a saving out of (#R322's rule), and correcting the corpus belongs to a round that can re-measure it on CI rather than to this one. ⚠ AND IT WAS NOT PAID OUT OF THE SPEC EITHER: tests/r439.spec.js is already one test, one boot and no fixed sleeps (it was five tests with six fixed waits first, measured at 6.5 s, and every wait became a waitForFunction on the condition it stood in for). Its four claims are the four only a renderer can answer: the model picker's RECTANGLE lies inside the legend's (the reported defect is a width, and «min-width:0» is the line that decides it — every other declaration can be present and the control still hang out, which is why this cannot be a source-shape check); the legend as a whole has nothing overflowing it (which is what found «.ecl-when» hanging out by 4 px, unnoticed since #R290 wrote it, and a per-control check would have passed); the isobar switch, PRESSED, turns the sub-layer on and goes off with its parent — the row was retired this round, so «reachable from nowhere» is a new way for it to break; and the four promoted rows are under the 気候・気象 heading rather than under その他 (beta), which is a position in the DOM."],
  ['#R424', 4610, "⚠⚠ BOTH CEILINGS MOVED, EACH BY THE MEASURED AMOUNT — core 30 -> 35, total 4,600 -> 4,610. "
    + 'Saying so plainly, as #R388 did for core and #R405 / #R410 / #R416 did for the total. The round is the '
    + 'Countries sub-line defect: at 1916 a Japanese reader read 「大日本帝国 / East Asia / Tokyo」 while the '
    + 'modern row beside it read 「北アメリカ」, because #R251 built the region table from ONE producer '
    + '(Natural Earth CONTINENT) and js/history.js is a second one with a sub-continental vocabulary. '
    + '⚠ THE CORE FIGURE IS MEASURED, NOT CHOSEN, AND THE FIVE ALWAYS-ON SUITES DID NOT MOVE: monitors 10, '
    + 'smoke 8, security 4, internal-qa 2, r157 1 = 25, plus this round`s spec at 10 = 35. tests/r416.spec.js '
    + 'leaves the gate by the rule that demoted tests/r405.spec.js a round ago, so the 5 s #R428 re-measured it '
    + 'at is not headroom this round may spend — it is a file that stopped being currentRoundSpec(). '
    + '⚠ THE 10 s IS THE SPEC`S OWN MEASUREMENT, taken the way #R405 and #R416 took theirs: serial, one '
    + 'worker, server already up, worker-scoped page, the reporter`s own duration for the test body — and '
    + 'NOT first in the worker, so the shared boot is not charged to it twice. 7,592 / 7,219 ms over two runs '
    + 'of the same four-file batch; entered at 10, which is #R416`s own headroom factor applied to the upper '
    + 'bound (it measured 2,360 ms and entered 3). '
    + '⚠ AND CALIBRATION WAS TRIED FIRST AND DECLINED, because the table disagrees with itself. The SAME '
    + 'batch measured tests/r416.spec.js at 1,888 / 1,734 ms against its entry of 3 and tests/r405.spec.js at '
    + '3,764 / 2,972 ms against its entry of 7 — those two would put this spec at 12–17 — while '
    + 'tests/r209.spec.js measured 22,743 / 20,942 ms against an entry of 10, the anchor #R402 used, which '
    + 'would put it at 4. #R322`s rule is that a table that disagrees with the machine is not a table to take '
    + 'a saving out of, and that cuts both ways: nothing was claimed from any of the three, and the direct '
    + 'measurement was entered instead. '
    + '⚠ AND IT WAS NOT PAID OUT OF THE SPEC. tests/r424.spec.js is the only thing this round wrote that can '
    + 'see the reported screen. The source-shape gates in tests/r424-checks.test.mjs can say the table covers '
    + 'js/history.js`s vocabulary and that the app`s own resolver answers in all nine languages — they cannot '
    + 'say the RENDERED row uses that resolver, which is the whole of what was wrong. Both halves were '
    + 'measured red by mutation, and each failed with the reported sentence: removing East Asia from the '
    + 'table gave 「East Asia / Tokyo」 beside 「北アメリカ / Washington, D.C.」, and putting the country '
    + 'card`s Region row back to raw gave 「East Asia」. The two languages it reads on screen (English and '
    + 'the reported Japanese) are a PRICE, stated in the spec`s own header: the other seven are answered by '
    + 'loading js/lang-registry.js and the four inline locale tables in node and asking pick(), which costs '
    + 'the browser budget nothing.'],
  ['#R428', 4600, "⚠⚠ BOTH CEILINGS MOVED BY THE MEASURED AMOUNT — total 4,598 -> 4,600 and core 28 -> 30 — AND THE TWO SECONDS ARE THIS ROUND'S OWN SPEC GETTING MORE EXPENSIVE, NOT A NEW FILE. Saying so plainly, because this file's message is «never raise it» and #R388 / #R405 / #R416 are the precedents for saying it out loud. #R416's production verification found the reported symptom arriving by a SECOND route — a band that wins its slot and then renders under the map's own control cluster, so the reader gets a rounded box with a sliver of text, exactly the photograph that started #R416. The fix makes `declutterNewsBands` ask `elementFromPoint` whether the canvas is on top before a band may CLAIM space, and the assertion that proves it can only be made in a browser. ⚠ THE ASSERTION HAD TO BE MADE ABLE TO FAIL FIRST: with the spec's own camera no band happens to land under the chrome, so the check passed with the fix removed — #R399's shape. The spec now pans until a real pin sits under whatever is covering the map (found by scanning with `elementFromPoint`, not by naming panels), and with the fix removed it reports THREE buried bands. That aiming step, the extra query and the per-band hit-test are the cost. ⚠ MEASURED, warm server, one worker, reporter's own duration for the test body: 3,362 / 3,527 / 3,571 / 4,123 / 3,568 ms over five consecutive runs — upper bound 4,123, entered as 5 against the 3 #R416 entered from 2,270 / 2,259 / 2,356. ⚠ AND THE PRODUCT COST WAS MEASURED SEPARATELY, BECAUSE A GATE'S SECONDS ARE NOT A USER'S: `declutterNewsBands` itself runs in a MEDIAN OF 6.7 ms over 44 pins (eight runs: 10 / 19.2 / 7.7 / 6.7 / 6.4 / 6.6 / 6.3 / 6.5), and it runs on settle, not per frame. ⚠ NOT PAID OUT OF ANOTHER ENTRY, DELIBERATELY: the only figures this round measured are its own spec's and the declutter's, and #R322's rule — a table that disagrees with the machine is not a table this round may take a saving out of — leaves nothing else it is entitled to touch."],
  ['#R416', 4598, "⚠⚠ THE TOTAL CEILING MOVED BY THE MEASURED AMOUNT — 3 SECONDS (4,595 -> 4,598) — AND THE CORE CEILING FELL BY TWELVE (40 -> 28). Saying both plainly, because this file's own message says «do not raise the ceiling», and #R388 and #R405 are the precedents for saying it. ⚠ THE CORE FALL IS NOT A SAVING THIS ROUND MADE, AND IS NOT CLAIMED AS ONE: adding tests/r416.spec.js makes IT `currentRoundSpec()`, so tests/r405.spec.js loses the free pass that rule gives and, at 7 s against CORE_MAX_S = 1, leaves the gate. The gate is now the five always-on suites plus this round's 3 — smoke 8, monitors 10, security 4, internal-qa 2, r157 1, r416 3 = 28 — measured, not chosen. ⚠ PART OF THAT FALL IS #R410's, NOT THIS ROUND'S: it re-measured security and internal-qa (its own ledger says −8) and left BUDGET_S at 40. The rule in this file is that the ceiling follows the floor down, so the figure is what the table now says, whoever made it true. The ceiling follows the floor down, which is the one direction this file allows. ⚠ THE 3 s IS THE SPEC'S OWN MEASUREMENT, taken the way #R405 took r405's: serial, one worker, worker-scoped page, the reporter's own duration for the test body — 2,270 / 2,259 / 2,356 ms over three runs, upper bound 3. THE SAME METHOD ON THE SAME MACHINE MEASURED tests/r405.spec.js AT 5,369 / 5,979 ms against its entry of 7, i.e. the method is not flattering this round's file. ⚠ AND THE 3 s WAS NOT PAID OUT OF THAT 1 s OF SLACK, DELIBERATELY: one second is inside the noise this machine showed on the same pair of files (wall-clock runs of r405 alone came out 46.8 / 51.2 / 59.8 s), and #R322's rule — a table that disagrees with the machine is not a table this round may take a saving out of — applies to a disagreement of one second exactly as it applies to one of eight times. ⚠ AND IT WAS NOT PAID OUT OF THE SPEC EITHER: tests/r416.spec.js is the only thing this round wrote that can see the reported defect at all. The band layer is `icon-text-fit:'both'`, so an empty `text-field` leaves the layer present, the feature present, and `queryRenderedFeatures` returning every band — 46 of 46 on the production map — while the pill draws with nothing inside it. Source-shape gates cannot tell those two states apart; the renderer can. The spec is one test, one boot, no fixed sleeps, and its three assertions are the three things only a browser can answer: the row is one row, every band that was drawn carries text, and a click at a pin's own pixel opens THAT event's detail without opening an outlet tab."],
  ['#R410', 4595, "⚠⚠ THE TOTAL CEILING MOVED AGAIN — 4,536 -> 4,595 (+59 s) — AND 8 s OF THE 67 WAS PAID. "
    + 'Saying so plainly, as #R388 did for core and #R405 for the total one round ago. The round is the '
    + 'era-label defect #R409 measured: the historical map named a country differently from the Countries '
    + 'list beside it, in two ways (the previous year’s name after a move back, and no era name at all on '
    + 'a first render). Both halves are ORDERING between two listeners on one clock, both were reproduced '
    + 'in a browser before anything was changed, and neither can be seen from the source: the feature '
    + 'property is «Germany» in the broken AND the fixed case, so a test that reads it is green while the '
    + 'screen is wrong. tests/r410.spec.js (+12, the gate: 1939 then back to 1916, reading the DRAWN text '
    + 'through the layer’s own text-field expression and the Countries list in the same evaluate) and '
    + 'tests/r410-late.spec.js (+55, nightly: the country attributes held back by a route so the borders '
    + 'draw before the table exists). '
    + '⚠ PAYMENT WAS LOOKED FOR FIRST, AND EIGHT FILES WERE MEASURED TO FIND IT. Every one is UNDERSTATED '
    + 'on this machine, not overstated — the same finding #R379, #R384 and #R405 wrote down: r175 120 s '
    + 'against 159 (five passing, none skipped — the clean run #R341 could not get), r186 186 against 150, '
    + 'r184-drone 378 against 145 (two failing, so not payment either way), r173 162 against 61, r204 144 '
    + 'against 49, r201 90 against 45, r203 102 against 32, and r355-cables 23.2 s of test time against 31 '
    + 'in the control run below. The ledger has been ratcheted long enough that the slack is gone. '
    + '⚠ WHAT WAS CLAIMED — 8 s, and it is what keeps BUDGET_S at 40 rather than bookkeeping. By the '
    + 'same-run-control method this file requires, on a QUIET machine (a first attempt was thrown away: a '
    + 'background measurement still held the dev server and all seven files failed). Control '
    + 'tests/r341.spec.js, entry 4, measured 1.98 s. security 1.53 s -> 4 (was 9) and internal-qa 0.28 s '
    + '-> 2 (was 5), both rounded UP from the control ratio so less is claimed than measured. This is the '
    + 'distinction #R405’s refusal turns on: it declined r184-routing because it measured 264 s against an '
    + 'entry of 30, i.e. there was no saving there to take. NOT claimed: monitors (5.36 s x 2.02 = 10.8 '
    + 'against an entry of 10) and r355-cables, both understated; and smoke, which #R388 measured at 72 s '
    + 'against an entry of 8 — which is why a single local number is never written straight into this table. '
    + '⚠ THE CORE CEILING DID NOT MOVE. Core is 8+4+2+10+1+12 = 37 against BUDGET_S 40, and the nightly '
    + 'half is deep BECAUSE IT IS MEASURED (55 > CORE_MAX_S); an unmeasured spec is core, which is the '
    + 'rule that stops a file dodging the gate by never being timed.'],
  ['#R405', 4536, "⚠⚠ THE TOTAL CEILING MOVED, AND IT MOVED BY THE MEASURED AMOUNT — 7 SECONDS (4,529 -> 4,536). Saying so plainly, because this file's own message says «do not raise the ceiling», and #R388 is the precedent for saying it. THE CORE CEILING DID NOT MOVE: the five always-on specs are 33 s of entries and tests/r405.spec.js measures 6.4 s and 6.6 s here (serial, server already up, worker-scoped page) — the ledger takes the upper bound, 7, and 33 + 7 = 40, which is exactly BUDGET_S. ⚠ THE 7 s WAS NOT PAID OUT OF A STALE-HIGH ENTRY, AND THE REASON IS A MEASUREMENT: #R337 named tests/r184-routing.spec.js (30 s) as still stale-high and untouched, so this round measured it — 4.4 MINUTES, 264 s, serial, deep tier, eight tests passing and one failing. It is stale by 8x in the OTHER direction. The same run found tests/r157.spec.js entered as 1 s and measuring 8.3 s. A table that says 30 where the machine says 264 is not a table this round may take a saving out of (#R322's rule, #R388's refusal for smoke.spec.js at 8 against 72), and the corrections belong to a round that can re-measure the corpus properly rather than to this one, which measured two files by accident. ⚠ AND IT WAS NOT PAID OUT OF THE SPEC EITHER, DELIBERATELY: tests/r405.spec.js is the only thing this round wrote that found the production defect — decorate() removes the card's .btn-read, js/news-ui.js then assigned .onclick on the null it left, and the exception took appendNewsBatch's whole forEach with it, so News fell back to the article feed while EVERY source-shape gate stayed green. WHAT WAS TAKEN OUT FIRST, so the 7 s is what is left after paying: the four fixed 4-second settles became one waitForFunction on the condition they were standing in for (23.8 s -> 9.1 s), and the four tests became one, which shares the worker-scoped boot instead of resetting between them (9.1 -> 6.4). loadEvents itself measures 450 ms — the rest is the boot every app-fixture spec pays."],
  ['#R388', 4529, "⚠⚠ THE CORE CEILING MOVED, AND IT MOVED BY THE MEASURED AMOUNT — 4 SECONDS (36 -> 40). Saying so plainly, because this file’s own message says «do not raise the ceiling», and #R347 is the precedent for saying it. The five always-on core specs measure 33 s and this round’s gate spec measures 7; the 36 was set by #R379, whose own gate spec cost 1 s, and no arrangement of a spec that LOADS A PLANET-SCALE LAYER reaches 3. ⚠ AND IT WAS NOT PAID OUT OF THE OTHER FIVE, DELIBERATELY: they were measured on this machine (monitors 8.8/7.2 against an entry of 10, security 3.5 against 9, internal-qa 2.5 against 5) and the SAME run measured tests/smoke.spec.js at 72 s against an entry of 8. A table that says 8 where the machine says 72 is not a table this machine may write into — #R322’s rule, and #R353’s refusal for the same two files. The round added tests/r388.spec.js (+7 s, the gate half: it switches the layer on and asserts that Iberia holds BOTH 1668 mm and 1435 mm — the one sentence the layer this round replaced could not have produced, because its gauge was a lookup on a country code) and tests/r388-detail.spec.js (+10 s, nightly: the click-through card found through queryRenderedFeatures, and the colour-axis switch read back off the renderer). Neither touches the network — data/railways/ is built offline by scripts/rail/*, so a push cannot go red because an Overpass mirror had a bad afternoon. ⚠ THE TOTAL, BY CONTRAST, WAS PAID OUT OF A STALE-HIGH ENTRY: tests/r184-imagery.spec.js carried 76 s and MEASURED TWICE here, serial, deep tier, server already up: 37.2 s and 42.9 s, four tests passing, none skipped. The ledger takes the UPPER bound (43) exactly as #R337 and #R322 did, so the saving claimed (33 s) is smaller than the one measured. ⚠ NOT USED FOR PAYMENT: r184-cesium-fs, r184-satellites and r174 were not measured this round and nothing is claimed."],
  ['#R384', 4545, "the cable round added tests/r384.spec.js (+3 s, gate: the card asked for Japanese — the country row, the RFS date and the thousands separator — and the legend's accuracy caveat RENDERED, plus a double legend refresh to prove it does not multiply) and tests/r384-legend.spec.js (+55 s, nightly: the same caveat through the language pill, jp for the positional path and fr for the inline-table one). ⚠ THE GATE HALF'S 3 s IS A LIKE-FOR-LIKE FIGURE, NOT A WALL CLOCK. Standalone it runs in 7.3 and 7.4 s — and tests/r379.spec.js, which carries an entry of 2, ran in 7.7 s in the same minute on the same machine, because about five of those seconds are the browser launch that a suite run pays once per worker. Both files use the shared page (tests/helpers/app.js), so the marginal cost really is the body; 3 is the control's 2 plus the 0.69 MB of subcables-meta.json this one also fetches. The nightly half is charged 55 against a standalone 25.1 s, i.e. over-charged on purpose. ⚠ THE 321 s CAME OUT OF A STALE-HIGH ENTRY, NOT OUT OF THE CEILING: tests/r174.spec.js carried 651 s and ran in 186 s — 9 tests, all passing, nothing skipped — WHILE this machine was running another Playwright spec, so 186 is an UPPER bound. Scaled by the local/CI ratio this file records (#R201: 0.68x) that is about 274 CI seconds and the entry is set to 330, exactly as #R354 did for r171: the saving claimed is smaller than the one measured. #R341 measured the same file at 396 s and declined to claim it because a failing test was waiting out a timeout in that run; this run had none. ⚠ NOT USED FOR PAYMENT, and worth writing down because this file keeps being asked for savings that are not there: smoke measured 102 s against an entry of 8, r176 144 s against 53, r195 59 s against 51 and r172 48 s against 52 — on this machine, today, four of the five candidates are UNDERSTATED, not overstated."],
  ['#R379', 4808, "the aircraft glyph round added tests/r379.spec.js (+2 s, gate: it publishes a synthetic "
    + 'aircraft of its own and reads the drawn pixels, so a fragment shader that will not compile cannot pass '
    + 'as a layer nobody switched on) and tests/r379-cesium.spec.js (+7 s, nightly: the rim/body billboard '
    + 'pairing, which needs a Cesium boot and is named so the tier rule keeps it out of the gate). '
    + '⚠ NO STALE-HIGH ENTRY EXISTS ON THIS MACHINE, and four were measured looking for one: r174 452.6 s '
    + 'against 651 BUT with a failing test burning 108 s of that (the exact trap #R341 and #R354 named, so it '
    + 'is not payment), r180-cesium 156.8 against 171, r181-cesium 191.0 against 143 and r182-cesium 724.0 '
    + 'against 639 — the last two are UNDER-recorded, not over. So the 9 s came from the two entries that '
    + 'ARE conservative, re-measured in the SAME run as a control the way this file requires: internal-qa '
    + '0.4 s against an entry of 10 (#R353 measured 0.5 s and set 10) → 5, and monitors 8.8 s against 14 '
    + '→ 10. The control is r341.spec.js — the closest shape to the new gate spec, same layer and no '
    + 'feed — which ran 7.9 s locally against its recorded 4, and r379.spec.js ran 2.3 s in that same run: '
    + '4 × (2.3/7.9) = 1.2, entered as 2. Core 50 → 36 and the gate ceiling follows it down; the total '
    + 'is unchanged, which is the point.'],
  ['#R355', 4808, "the submarine-cable round added tests/r355.spec.js (+8 s, gate: switch the cable row on and read the eleven paint/layout properties the brief forbids changing) and tests/r355-cables.spec.js (+31 s, nightly: the first-visit boot, OFF->ON->OFF->ON, the layer audit, the two click popups, and a load with data/subcables.json blocked). Paid for by re-measuring tests/r186.spec.js, which carried 315 s: all twelve of its tests now pass in 110.7 s of test time / 2.5 min of wall clock, and the entry is set to the conservative WALL figure of 150. Core 64 -> 50, total 4,934 -> 4,808."],
  ['#R354', 4934, 'the company atlas added tests/r354.spec.js (+4 s, the gate half: it opens a company, checks that NOTHING of data/companies/ was fetched before that, and that a second company REPLACES the first rather than stacking on it) and paid for it many times over out of tests/r171.spec.js. It carried 424 s and ran in 210 - 14 tests, all passing, nothing skipped, on a quiet machine with the server already up. 210 is scaled by the local/CI ratio this file already records (#R201: r196 61/90, r200 18/26, i.e. 0.68x) to about 309 CI seconds, and the entry is set to 330 on the conservative side, exactly as #R322 and #R337 did - the saving claimed is smaller than the one measured. ⚠ NOT USED FOR PAYMENT, and worth writing down because this file has said the opposite twice: r184-drone and r184-routing were BOTH re-measured this round and neither is stale-high. r184-drone ran 3.8 min against an entry of 40 - inflated by test 6 failing and waiting out its timeout, which is the exact trap #R341 named - and r184-routing ran 3.7 min against 30. #R337 and #R341 called both of them stale-high; on this machine, today, they are understated, not overstated.'],
  ['#R353', 5024, 'Volcano Intelligence added TWO specs and the suite still went down. tests/r353.spec.js (+5 s) is the gate half — it opens the intelligence card and switches the four colour modes with NOTHING answering on the network; the three claims that DO need USGS, the Smithsonian relay and an ArcGIS service are tests/r353-live.spec.js (+6 s, deep). ⚠ BOTH WERE PAID FOR OUT OF STALE-HIGH ENTRIES, NOT OUT OF THE CEILING: internal-qa 22 -> 10 (measured 0.5 s; it boots once for three tests now) and r184-routing 40 -> 30 (measured 16.4 s; 30 is #R210s own arithmetic before it was rounded up, and #R337 and #R341 both named this entry as stale-high and untouched). ⚠ NOT USED FOR PAYMENT: the same run measured smoke at 66.5 s against an entry of 8, which is why a single local number is never written straight into this table.'],
  ['#R341', 5084, 'tests/r341.spec.js (+4 s, the gate half: it needs no live feed, so a push cannot go red because a provider had a bad afternoon) and tests/r341-live.spec.js (+6 s, deep: the claims that DO need real aircraft) were paid for by re-measuring tests/r184-drone.spec.js. It carried 145 s and ran in 35 - and 35 was measured while this machine was running eleven other specs at --workers=2, so it is an UPPER bound; the entry is set to 40 on the conservative side, exactly as #R209 and #R210 did. THE STALENESS WAS ALREADY WRITTEN DOWN: #R209 named r170, r184-drone and r184-routing as 421 s of pre-#R208 figures for files that now boot ONCE, and said in as many words that it did not touch them. r184-drone boots once for ten tests, six of which run in under a second. NOT USED FOR PAYMENT, though all four measured far below their entries: r174 (651 -> 396), r186 (315 -> 194), r185 (274 -> 178) and r175 (159 -> 155) each had a failing or self-skipping test in the run, so their totals include a 60-90 s wait that resolved into nothing rather than a file that got faster.'],
  ['#R337', 5179, 'this round added TWO spec files and paid for both. tests/r337.spec.js (6 s) is the cheap half — the temperature legend switch and the Chronos ruler — and stands in the gate as the current round’s spec; tests/r337-atlas.spec.js (24 s) holds the two claims that need the Atlas chunk and the country table, and is named so that scripts/tiers.mjs’s «r + digits» rule does NOT pull it into the gate (the same shape as r318-atlas). ⚠ THE 30 s CAME OUT OF A STALE-HIGH ENTRY, NOT OUT OF THE CEILING: tests/r170.spec.js carried 108 s, a figure measured before #R208 converted it from nine boots to one, and #R209 named it in this file as still stale and did not touch it. MEASURED TWICE on this machine, serial, with the server already up: 60.3 s and 76.5 s — the spread is another session building at the same time, so the ledger takes the UPPER bound (77) and the saving being claimed is the smaller one. 5,180 -> 5,179, and the ceiling follows the measurement down as #R322 did. r184-drone (145 s) and r184-routing (40 s) are still stale-high and still untouched.'],
  ['#R322', 5180, 'tests/r322.spec.js (+4 s) was paid for by re-measuring tests/r193.spec.js: it carried 71 s and runs in 46. MEASURED TWICE, both times while this machine was busy with another suite — so 46 is an UPPER bound and the ceiling is being lowered by less than the file actually gained. ⚠ tests/r192.spec.js (66 -> 63) and tests/r196.spec.js (90 -> 79 alone, 100 under load) were NOT changed: this machine spreads those two by more than the difference, and a ratchet fed by noise stops being a ratchet. The suite went 5,201 -> 5,180 and the ceiling followed it down, as #R195 and #R196 did for the shell.'],
  ['#R210', 5201, 'tests/r210.spec.js (+10 s, one boot for four tests — the first-visit branch was left OUT of it because a second boot cost 15.2 s of a 66 s ceiling for one expression, and is a source check instead) was paid for by re-measuring tests/r184-routing.spec.js: 104 s was a pre-#R208 figure for a file that now boots ONCE for nine tests, so 104 − 8×9.2 ≈ 30, corrected to 40 on the conservative side exactly as #R209 did for r179-engine'],
  ['#R209', 5201, 'tests/r209.spec.js (+10 s, one boot for five tests) was paid for by re-measuring tests/r179-engine.spec.js, which had carried a pre-#R208 figure of 68 s for a file that now boots once (−28 s)'],
  /* ⚠ (#R206) THE NEW SPEC WAS PAID FOR OUT OF A BOOT, WHICH IS WHERE THIS SUITE'S TIME LIVES.
     tests/r206.spec.js is new (+7 s, measured locally) and tests/r192.spec.js paid for it: its four
     tests each took a fresh `page` fixture and booted the whole app into it, so three of the four
     boots existed only because the fixture is per-test by default. Every CORE spec in this suite
     already shares one page across its describe (smoke, internal-qa, monitors, security, r163,
     r197) — this is that pattern, not a new one, and it is the same payment #R201 made.
     MEASURED on this machine, same build, same worker count, both directions:
       before (4 boots) 83.6 s → after (1 boot) 56.2 s, 4 passed both times.
     The table's 98 s is a CI figure, so it is scaled by the ratio this machine measured
     (98 × 56.2/83.6 = 66) rather than replaced with a local number; CI's `shard-plan --update`
     re-measures it on the merge and the entry becomes a CI figure again.
     ⚠ Separately, and NOT visible in this table because it is not browser time: the every-push gate
     lost 26 s in scripts/static-checks.mjs (25.4 s → 4.3 s; 90 % of it was 501 sequential
     `node --check` spawns) and `npm test` went 77 s → 45 s of wall clock. */
  ['#R206', 5220, 'tests/r192.spec.js stopped booting the app four times to ask four questions (−27.4 s measured locally, −32 s of the CI figure), which paid for tests/r206.spec.js (+7 s)'],
  ['#R197', 5200, 'the viewpoint sweep merged out of r172/r173/r176/r177/r178 into r179 (−21.4 min), and nine specs that were CHARGED p75 were measured instead (−11.7 min of pure fiction)'],
  /* ⚠ (#R201) AND THIS ROUND ADDED A SPEC AND STILL WENT DOWN, WHICH IS THE MECHANISM WORKING.
     tests/r201.spec.js is new (+45 s) and had to be paid for:
       · EIGHT specs chose their renderer by booting the app, writing `intmap_engine` into
         localStorage, and booting AGAIN — the app reads the key at load, so the choice could not be
         made after the load that had to honour it. tests/helpers/engine.js seeds it with
         addInitScript BEFORE the first load, and only if nothing has written it (which is what keeps
         "switch back to MapLibre" testable — the reason r180-cesium gave for not doing this).
         MEASURED, 3 reps: the removed load is 1,047 ms (cesium) / 298 ms (maplibre) on the
         development machine, which runs this suite at 0.68× of CI (r196 61 s/90 s, r200 18 s/26 s),
         so 1.54 s / 0.44 s of CI time per boot. 41 boots × their engine = −56 s.
       · tests/r197.spec.js lost the space-BUTTON test (the button is gone): 40 s → 6 s.
     Net −45 s, and the ceiling follows it down. The cesium files will drop further than the figure
     above the next time CI runs `shard-plan --update`: the per-boot saving on a runner with no GPU
     is not 1 s (#R186 measured 9,160 ms vs 3,192 ms for a boot there), but a number that has only
     been measured HERE is not a number to write into a table CI schedules from. */
  ['#R201', 5150, 'eight specs stopped booting the app twice to choose a renderer (−56 s, measured per boot), and the space-button test went with the button (−34 s), which paid for tests/r201.spec.js (+45 s)'],
  ['#R203', 500, 'the ceiling stopped governing "the suite" and started governing THE TIER THAT RUNS EVERY TIME: 5,123 s of measured serial time split into a 424 s gate (29 files) and a 4,699 s nightly (27 files) — see scripts/tiers.mjs. Nothing was deleted; what changed is what stands between an edit and a push'],
  ['#R205', 96, "the price came down (scripts/tiers.mjs: CORE_MAX_S 10 → 6 s), which took six legacy per-round specs out of the gate, and #R204's own 49 s spec demoted itself when this round's arrived. Gate 17 files/173 s → 11 files/87 s. Separately, `npm test` now runs its source half and its browser half AT THE SAME TIME (scripts/test-parallel.mjs) — that is wall clock, not serial time, so it does not appear in this table"],
  ['#R204', 180, 'membership of the gate became a PRICE rather than a list (scripts/tiers.mjs: CORE_MAX_S = 10 s), because #R203 left CORE as the DEFAULT and 281 s of its 484 s sat in nine per-round regression files nobody had looked at. The gate is 17 files; the second ceiling is now the TOTAL, which this round did not move'],
];

const dur = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'durations.json'), 'utf8'));
const measured = Object.entries(dur).filter(([, v]) => typeof v === 'number' && isFinite(v));
const specs = fs.readdirSync(path.join(ROOT, 'tests')).filter(f => f.endsWith('.spec.js'))
  .map(f => 'tests/' + f)
  /* Two files are not part of the suite this budget governs, and both are excluded because they do
     not RUN in it — not because excluding them is convenient:
       · prod-smoke runs against the deployed site, after the merge;
       · r184-imagery-profile is the renderer PROFILING instrument, which playwright.config.js keeps
         out of the default run because it is a measurement rather than a gate (#R184). */
  .filter(f => !/prod-smoke|-profile\.spec/.test(f));

const times = measured.map(([, v]) => v).sort((a, b) => a - b);
const p75 = times.length ? times[Math.floor(times.length * 0.75)] : 0;

const rows = [];
for (const s of specs) {
  const known = typeof dur[s] === 'number' && isFinite(dur[s]);
  rows.push({ spec: s, t: known ? dur[s] : p75, known, deep: isDeep(s) });
}
const core = rows.filter(r => !r.deep), deep = rows.filter(r => r.deep);
const sum = (a) => a.reduce((x, r) => x + r.t, 0);
const total = sum(core), deepTotal = sum(deep);
const unmeasured = rows.filter(r => !r.known);

if (process.argv.includes('--report')) {
  process.stdout.write('spec                                    time    share  tier\n');
  for (const r of [...rows].sort((a, b) => b.t - a.t)) {
    process.stdout.write(r.spec.padEnd(40) + String(r.t).padStart(5) + 's'
      + (100 * r.t / (total + deepTotal)).toFixed(1).padStart(7) + '%  ' + (r.deep ? 'deep' : 'core')
      + (r.known ? '' : '   (unmeasured — charged p75)') + '\n');
  }
  process.stdout.write('\ncore  ' + (total / 60).toFixed(1) + ' min over ' + core.length + ' specs; ceiling '
    + (BUDGET_S / 60).toFixed(1) + ' min\ndeep  ' + (deepTotal / 60).toFixed(1) + ' min over ' + deep.length
    + ' specs\ntotal ' + ((total + deepTotal) / 60).toFixed(1) + ' min; ceiling '
    + (TOTAL_BUDGET_S / 60).toFixed(1) + ' min\n');
  process.exit(0);
}

process.stdout.write('test budget: core ' + (total / 60).toFixed(1) + ' min over ' + core.length + ' specs'
  + (unmeasured.length ? (' (' + unmeasured.length + ' unmeasured, charged p75 = ' + p75 + 's each)') : '')
  + ' — ceiling ' + (BUDGET_S / 60).toFixed(1) + ' min; whole suite ' + ((total + deepTotal) / 60).toFixed(1)
  + ' min over ' + rows.length + ' specs — ceiling ' + (TOTAL_BUDGET_S / 60).toFixed(1) + ' min\n');

function over(what, got, cap, hint) {
  process.stderr.write('\n✗ THE ' + what.toUpperCase() + ' TIER IS OVER ITS CEILING by ' + ((got - cap) / 60).toFixed(1) + ' min.\n'
    + '  Do not raise the ceiling. Take the time out instead — `node scripts/test-budget.mjs --report`\n'
    + '  shows where it is, and #R197 is the worked example: five files were sweeping one invariant.\n'
    + (hint ? '  ' + hint + '\n' : '')
    + '  The last change: ' + HISTORY[HISTORY.length - 1].join('  ') + '\n');
  process.exit(1);
}
if (total > BUDGET_S) over('core', total, BUDGET_S,
  'A file over CORE_MAX_S already leaves the gate by itself (scripts/tiers.mjs); if this is over, the'
  + '\n  always-on suites (or a spec that just joined at the price) have grown — make them faster, do not re-tier them.'
  + '\n  (This is the FIXED gate: the specs a change touched are not counted here — see BUDGET_S.)');
if (total + deepTotal > TOTAL_BUDGET_S) over('whole suite', total + deepTotal, TOTAL_BUDGET_S,
  'Moving a file into `deep` is not a way out of THIS one: it is the same total either way.');
/* ⚠ a ceiling that is not tracking the floor has stopped asserting anything (#R194) — but the slack
   is scaled to the tier, or the 300 s that is right for an 80-minute suite would be 60% of an
   8-minute one and the gate could double without complaint. */
for (const [what, got, cap] of [['core', total, BUDGET_S], ['whole suite', total + deepTotal, TOTAL_BUDGET_S]]) {
  const slack = Math.max(60, Math.round(cap * 0.12));
  if (got < cap - slack) {
    process.stderr.write('\n✗ THE ' + what.toUpperCase() + ' CEILING IS STALE: that tier is '
      + ((cap - got) / 60).toFixed(1) + ' min under it. Lower it to ' + Math.ceil((got + slack / 2) / 30) * 30
      + ' and record why in HISTORY.\n  A ceiling that is not tracking the floor has stopped asserting anything (#R194).\n');
    process.exit(1);
  }
}
process.stdout.write('✓ test budget OK\n');
