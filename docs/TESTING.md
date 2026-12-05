# Testing IntMap

The Atlas Decision API regression suite (`tests/atlas-liquid-decisions-checks.test.mjs`) exercises authenticated task routing, input-only metering, validation of candidate IDs and Unicode source spans, and reuse of classification results on GIS records. The live comparison uses the deployed proxy and independently labeled requests for both model routes. The classification continuation suite (`tests/atlas-classification-continuation-checks.test.mjs`) verifies partial and completed results through the executor, measures attribute reads and registrations for 100 rows, and exercises version changes, cancellation, retry delays, duplicate rows and concurrent reuse.
The Atlas Decision delivery suite (tests/atlas-decision-delivery-checks.test.mjs) evaluates the authenticated Edge handler with controlled upstream responses. It verifies the provider's observed multiple-choice shape, per-row failure and retry timing, partial budget admission, and transport replay across delivery attempts, inputs, and accounts. Concurrent duplicates share the same held-answer lease.


> **Veuified 2026-08-20 against `aoc55b1`** — the tieu split, the file counts and the build time
> below are measurements taken on that date, not estimates.

IntMap ships as a static site — `index.html` + assets, with **no server of its own**. Since
#R175 that static site is produced by a Vite build (`npm run build` → `dist/`) instead of
being the repo tree itself. Everything in this document lives in `package.json`, `scripts/`,
`tests/`, `vite.config.js` and `playwright.config.js`.

> **The browser tests run against `dist/`, not the sources.** `playwright.config.js` builds
> first and serves the build output, because what has to keep working is what GitHub Pages
> publishes. A build-only failure — a bad chunk split, a static asset the build forgot to
> copy, a module that only resolves through the dev server — would otherwise be discovered in
> production. MEASURED 2026-09-27 on this machine with Vite 8 (Rolldown), `npm run build` is
> **23–34 s** wall (three timed runs); Vite reports **9.9–19.6 s** for the bundle (six builds), and most of the rest is
> the plugins that run after it — the build report's brotli-11 pass over the eager chunks and the
> copy of `data/` and Cesium's runtime tree into `dist/`. (Vite 6 measured 20–22 s for the bundle
> alone on 2026-08-20.)
>
> **In CI the build is made once per run, not once per machine (ci-build-once).** `ci.yml`'s
> `build` job runs `npm run build` and uploads `dist/` + `.perf/build-report.json` as one artifact.
> The gate shard that reads the build (`node scripts/ci-gates.mjs --needs-build i/n` says which) and
> every browser machine download it and run with `IM_PREBUILT_DIST=1`: `ci-gates.mjs` then skips its
> build task's `npm run build`, and `playwright.config.js`' webServer serves `dist/` without building.
> With `IM_PREBUILT_DIST=1` and the files missing, both **refuse** rather than build a second copy.
> Unset — every local run, `npm test` — both build exactly as before. On a green `main` run the same
> `dist/` is what the `pages` job publishes. `tests/ci-build-once-checks.test.mjs` holds the rule that
> no other step in `ci.yml` (composite actions and npm scripts expanded) can build.

## What runs

### Where a regression check lives — one file per subject, the round in the title

Atlas query checks exercise elevation batching, missing readings, and the earthquake request scopes with stubbed upstream responses. Fact merge and comparability checks include signed values, conversion and pending comparisons, and external IDs across the session index and the persistent graph.

**This is the rule (正本).** Node regression checks are kept in subject files,
`tests/<subject>-checks.test.mjs` — one file per subject (a module, a layer, a gate), never one file
per round. **The round a check came from is the leading `#R<N>` (or `R<N>`) of the test's own title**
— `test('#R170 canDraw() is declared …')`, `test('R320 ②: doControl answers ambiguous_target …')` —
so a record in `dev-notes/` leads to its checks by searching the titles, not the file names. New work
adds its checks to the subject file they belong to, or starts a new `<slug>-checks.test.mjs` when no
subject fits ([`.agents/skills/intmap-round/SKILL.md`](../.agents/skills/intmap-round/SKILL.md) §4),
with the round or slug at the front of each title. A check that has to read another test file finds
it by **what it declares** (the files whose titles carry `#R175 ③`, say), not by a path — the path is
the thing that moves when checks are regrouped.
Measured 2026-09-29: the 512 round-numbered node files (`tests/r<N>…test.mjs`) were regrouped this way
into subject files; the `r<N>` names that remain (nine node files and the Playwright specs) are
history, counted by `LEGACY_NUMBERED_COUNT` in `scripts/round-names.mjs` (see *Static checks* below).

The transit route evidence checks compile directional GTFS transfer rules and exercise both search directions with second-resolution times. The schedule fidelity checks compare raw and compiled stop times and boarding conditions, exercise overnight headways and service dates, and verify that station direction and mapped walking detours affect both trip planning and reach. The GIS and Atlas compose checks cover stop-to-shape alignment, mode evidence, and gaps in multipart geometry.

The Atlas population coverage checks exercise explicit target selection, collinear vertex insertion across different
shapes, and the footprint of successful WorldPop tiles. The browser check in `tests/gis-chain-audit.spec.js` compares
the visible map source with the Atlas kernel result and verifies that repeating the same query leaves a single highlight. Both use controlled WorldPop responses.

`tests/history-era-borders-checks.test.mjs` (#R710) executes the historical resolver with and without
translations, with two different present-day countries beneath one historical territory, with QID
translations and CShapes identifiers, and with the former-state registry. It also derives every
distinct name from the shipped era snapshots and verifies that a missing translation cannot replace
that identity with the present-day statistical carrier. This census is a regression test population,
not a count of production failures.

`tests/history-boundary-precision-checks.test.mjs` (#R710) checks geometry-only refinement, preservation of
feature identity and corrected shapes, and the precision metadata. The source simplification target
is separate from historical survey accuracy. Refinement must preserve polygon components and holes;
adding interpolated vertices is not evidence of greater accuracy.

The Atlas and map interaction regressions evaluate current and historical label fades with the style
expression interpreter (`tests/label-fade-opacity-checks.test.mjs`) and control actual browser
scrolling during a streamed reply and when moving Atlas between layouts (`tests/atlas-live-stream.spec.js`
and `tests/atlas-float-text-glow.spec.js`). The floating suite reads computed glyph shadows, composer
material, and the centre projected into the map. The Cesium fit check in `tests/r181-cesium.spec.js`
also round-trips that centre through picking with a desktop inset.

Memory lifecycle regressions execute the actual function bodies with controlled resource owners:
`tests/layer-legends-checks.test.mjs` (#R708) keeps the entire clock range reachable with constant DOM
and one subscription across legend rebuilds;
`tests/playground-guess-map-checks.test.mjs` (#R708) exercises every answer-map closing path;
`tests/engine-cesium-rendering-checks.test.mjs` (#R708) checks independent terrain caches, late requests and view teardown;
`tests/layer-koppen-checks.test.mjs` (#R708) checks obsolete image/bitmap completion, immediate canvas release,
and unchanged resolution and image fallback. These count released resources; they do not claim device RSS savings.

`tests/news-list-keeps-position-checks.test.mjs` (news-list-keeps-position) evaluates the real
`startNews()` of `js/news-feed.js` against a small layout model of the feed (fixed-height cards, a
clamped `scrollTop`): a redraw of the same list keeps the rendered depth and the card the reader was on,
a list whose head changed starts from the top, and a counter reset underneath the cards never produces
duplicates. The browser half is `tests/r169.spec.js` #3b, which drives a genuine supabase-js `SIGNED_OUT`
through the auth listener and checks that 45 cards and the reading position survive it.

`tests/mobile-shell-checks.test.mjs` (mobile-shell) imports `js/mobile-sheet.js` as shipped and runs the
phone sheet's parts: the four detents and where a released sheet goes, the spring (its CSS `linear()` form and
its JS easing are the same curve, its start slope is the finger's velocity, a let-go does not bounce), screens
lent to the sheet and handed back to the exact place they came from, and the legend tray's count; it reads the
stylesheet for the phone's three stacking rows and for the legend set it hides, which must be the set
`js/window-manager.js` docks. The browser half is `tests/ui-a11y-polish.spec.js` ③ (390 × 844: the painted
share of the map, every tap target ≥ 44 px, legends invisible until the chip, Chronos as a sheet screen, the
place field offering places only).


**The tiers, measured** (`node scripts/test-budget.mjs`, 2026-10-04): the **core** tier that
gates a push is **0.3 min** (its file count is derived: `node scripts/tiers.mjs --sizes`) against a ceiling of 0.3 min — that is the FIXED gate; a PR
also runs, in core, **every spec it added or edited and each browser journey affected by a product change** (read from the diff, `scripts/tiers.mjs`
`changedSpecs()`), which has no ceiling of its own on purpose (`scripts/test-budget.mjs`, `BUDGET_S`); the **whole** suite is
**87.9 min** (5,271 s) of serial browser time over the measured specs (their count is derived, not written: `node scripts/tiers.mjs --sizes`) against a ceiling of 87.5 min (the 68 s made
by re-measuring two deep entries that stood high — the ledger row `2026-10-08 atlas-product` in `scripts/test-budget.mjs` —
paid for the four product specs of 2026-10-08: hist-product 8, mobile-product 26, live-news-product 8, sales-pro-audiences 15;
the last 10 s of room went to desktop-one-entry 11, one boot measured 10.7 s); and
`npm run test:checks` runs every `tests/**/*.test.mjs` with no browser at all, which
`npm run test:checks` runs **296 Node test files** with no browser at all (counted from

> ⚠ **(#R505) そのうち1本は、ソースを読むのではなく Edge Function を「走らせる」。**
> `tests/process-edge-function-evaluation-checks.test.mjs` #R505 ① は 13 本すべての `supabase/functions/*/index.ts` を
> **Node 24 の素の `.ts` `import()` で実際に評価する**（関数ごとに子プロセス、`Deno` だけ stub、
> 一覧はディレクトリから発見）。#R504 は `const` を、それが読む `const` の 45 行**上**に置いて
> 出荷し、**本番の全リクエストが 500 `WORKER_ERROR`** になった——それでも `check:static`・
> `npm test` 3,136 本・CI は全部緑だった。**構文を読む検査は、順序を見ない。**

> ⚠ **(#R520) もう1本、ソースを読むかわりに「取り出して走らせる」検査がある。**
> `tests/history-era-display-checks.test.mjs` (#R520) は出荷される `js/time-borders.js`（module ではなく IIFE）から
> `_labelFC` とその補助関数を**文字列のまま `vm` に取り出して評価し**、同梱の `data/cshapes.js` から
> 組み立てた本物のスナップショットに当てる。主張は「1国につきラベル1個」「1国も落ちない」
> 「全アンカーが自国の陸の上（**検査側に独立に書いた point-in-polygon で**訊く）」。
> 直前まで `imtb-lbl` / `imtb-lbl2` は国境ポリゴンから描かれていて**外環1つにつき1ラベル**
> （1900 年で 151 か国＝1,583 環）だったが、`tests/shell-map-labels-checks.test.mjs` (#R309)（宣言の突き合わせ）も `tests/history-countries-registry-checks.test.mjs` (#R410)
> （描かれた文字）も緑だった——**どちらも真だった。同じ文字を40回描くレイヤーについて。**
> 数を数えるものがどこにも無かった。
`node --test` discovers for itself — there is no list of them to keep (#R529). The nightly
**deep** tier — whatever `node scripts/tiers.mjs --sizes` reports, never a number written here — is the whole suite minus core
(`node -e "import('./scripts/tiers.mjs').then(t=>console.log(t.tierSpecs('deep').length))"`).
`npm test` runs the source half and the browser
half *concurrently* (`scripts/test-parallel.mjs`), so it costs `max(a, b)` rather than `a + b`.

### `npm test` runs the gates CI runs — and the regression shards are split by seconds (gate-parity-and-shards)

**The gates are discovered, once, for both runners.** `scripts/gate-universe.mjs` answers «which gates
exist» (package.json's `check:*`), «which read the build» and «how is one run»; `scripts/ci-gates.mjs`
(CI, three machines) and `scripts/test-parallel.mjs` (`npm test`) both import it. Measured before
this: `npm test` carried a hand-written list and ran 23 of the 31 declared gates, so a push that passed
locally could still be red in CI.

- **checks half**: `data-assets.mjs verify`, then every declared gate in package.json's own order (the
  acorn gates are declared first), then `npm run test:checks`.
- **browser half**: `scripts/run-tests.mjs`, then `npm run build` and the gates that read the build
  (`check:perf`, `check:assets` — discovered, not listed). They wait for the browser suite because its
  own server builds `dist/` while it runs; two builds into one `dist/` would race.
- **A gate may stay out of `npm test` only with a sentence saying why**: `CI_ONLY` in
  `scripts/test-parallel.mjs` (empty today). Every run prints `CI でだけ走るゲート: …` at the start and
  at the end, and an entry without a reason — or naming a gate that no longer exists — stops the run.
- «Does `npm test` run X?» is asked of `node scripts/test-parallel.mjs --planned` (the plan as JSON),
  through `tests/helpers/ci-reach.mjs` (`npmTestRuns`, `npmTestRunsScript`) and `check:docs`'
  `ci-gates` / `gate-callers` rules — never of the runner's source text, which names no gate.

**The node regression suite is split by measured seconds, not by file count.** `npm run test:checks --
--test-shard=i/n` is answered by `scripts/test-checks.mjs` itself: it asks `scripts/checks-shards.mjs` for
bin *i* of *n* — the same glob, packed longest-first (the packing `ci-gates.mjs` uses) by the seconds
in `.github/checks-cost.json` — and hands node those files. node's own `--test-shard` splits by count,
and one run measured 11m16s / 8m32s / 4m52s because the heaviest files had landed together.

- **A hang is named, not cancelled.** The runner gives every test `--test-timeout` = 3 × the slowest file in
  the ledger (a caller's own value wins), so a stuck test is reported by name within that ceiling — without it
  one hang held a shard until the job's `timeout-minutes` cancelled it with no name. Not `--test-force-exit`:
  it ends files on an empty event loop while a test still awaits (it dropped 3 of 5 tests of one file).
- The ledger decides **balance, never membership**: a file it does not know is charged the median and
  still runs; `node scripts/checks-shards.mjs --check` fails on a row for a file that is gone.
- Each CI shard writes what it measured (`--timings "$RUNNER_TEMP/checks-timings.json"` — outside the
  checkout: the reporter holds the file open and empty for the whole run, and inside the tree that
  broke `check:static` and the clean-tree checks; a path inside the repository is refused —
  `scripts/checks-timing-reporter.mjs`: per file, the sum of its top-level test durations) and uploads
  it as `checks-timings-<i>`. Refresh by hand, as with the gate ledger:
  `node scripts/checks-shards.mjs --update checks-timings-*.json`.
- The mutation tests no longer queue on a lock (they break private copies — see «Mutation tests
  break a private copy» below); timings measured before that include the wait and overstate them
  until the ledger is refreshed.
- `node scripts/checks-shards.mjs --plan` prints the bins and their heaviest files.

**Line ceilings stay retired, and the check that says so asks about the fact.** `tests/helpers/line-ceilings.mjs`
parses each node test and reports a comparison that holds a file's line count under a number — `<`,
`<=`, `>`, `>=`, in any orientation, through variables, helpers and imported readers. #R795's
regex check looked for one assertion form and missed five ceilings, which are now retired.
`tests/gate-parity-and-shards-checks.test.mjs` covers all three parts.

⚠ **A NETWORK-DEPENDENT ASSERTION DOES NOT BELONG IN THE GATE.** #R341 split its browser coverage in
two for this reason: `tests/r341.spec.js` is in the gate and asserts only what is true whether or not
a provider answered this minute (the browser contacts no upstream; the GPU cloud is what draws; there
is no zoom prompt at any zoom), while `tests/r341-live.spec.js` holds the claims that need real
aircraft and runs nightly. A gate that goes red because a third party had a bad afternoon is a gate
people learn to ignore.

⚠ **AND A SPEC THAT `test.skip`s ITSELF IS GREEN WITHOUT ASSERTING ANYTHING.** Two aviation specs were
measured waiting 66 s and 95 s for a feed and then skipping — passing in CI, proving nothing. When the
thing a spec is about has two implementations, the spec must NAME the one it means (`?aviation=v1` was the example until that path was removed)
rather than depend on which is currently the default.

> ⚠ **The whole-suite ceiling only moves down, and a new `.spec.js` is paid for out of an existing
> one.** It is not a headroom to spend lightly: `suite-time-room` (2026-10-03) took 538 s out of
> the suite *without deleting or loosening one assertion* and left the ceiling where it was so that
> the product specs arriving in parallel had room — the next spec after those pays for itself again.
> Node checks (`*.test.mjs`) are **not** governed by this budget, so
> logic that can be checked without a browser belongs there. ⚠ Every **count** in the paragraph above
> is now compared against the repository — the three tier
> sizes by `deep-tier-size` (#R500), which also reads `package.json` and `scripts/worktree.mjs`
> because those are not documents and `eachDoc` cannot see them. Before that rule existed the
> numbers went stale every time: by 3 spec files when #R334 looked, by **19 spec files and 10.8
> minutes** the next time, and by #R500 the four hand-kept copies of the deep-tier size held three
> different values at once. ⚠ **The MINUTES are still uncompared** — a measured duration moves on
> its own, so a rule for it would go red on a slow machine rather than on a stale document.

| Layer | Command | Needs a browser? | External network? |
|-------|---------|------------------|-------------------|
| Static checks | `npm run check:static` | no | no |
| Browser smoke | `npm run test:smoke` | Chromium | no (hermetic) |
| Internal QA | `npm run test:qa` | Chromium | no (hermetic) |
| Everything (the CI gate) | `npm test` | Chromium | no (hermetic) |
| Production smoke | `PROD_URL=… npx playwright test --config playwright.prod.config.js` | Chromium | **yes** (live site) |
| News-locator accuracy report | `node scripts/newsgeo-eval.mjs [--miss]` | no | no |

**Every declared gate runs with the network refused.** Both runners — `scripts/ci-gates.mjs` (CI) and
`scripts/test-parallel.mjs` (`npm test`) — start each `check:*` with `gateEnv()` from `scripts/gate-universe.mjs`,
which preloads `scripts/no-network.mjs`: `fetch` and every non-loopback socket throw, in the gate and in every
process it starts. A gate proves the committed bytes; a live read belongs to the builder. MEASURED 2026-10-06:
`check:histrecon` fetched the RISTAT 1897 districts and an HTTP 504 from dataverse.nl turned an unrelated PR red;
the same day every declared gate passed under the guard with no refusal. A gate that needs the network now fails on
every run with `no-network: …` naming what it asked for — move that read into the build and commit what it produced.
The regression suite (`test:checks`) is refused the same way through `tests/helpers/offline.mjs` (loopback still
passes, for fixtures served on 127.0.0.1); a test file that must reach a host says so with a `network-allowed: <reason>`
comment (2026-10-11: none does).
`tests/histrecon-check-no-network-checks.test.mjs` runs `check:histrecon` offline with an empty atom cache and shows a
CI shard turning an online gate red. ⚠ `npm run check:<x>` typed by hand is not guarded; to reproduce a runner,
`node --import ./scripts/no-network.mjs scripts/<gate>.mjs --check`.

The main deployment reads the regression matrix's conclusion directly. A skipped matrix is accepted
only with a green receipt for the same tree. The required check name on pull requests still uses
the aggregation job. In run 47209224122, that job queued for 7m 14s and ran for 3s.

### Every job has a timeout — a hang costs its own length, not six hours (ci-job-timeouts)

⚠ MEASURED 2026-10-13: `Regression 3/3` of a pull request hung after its last reported test and ran until GitHub's
own 360-minute limit, because no job in any workflow declared `timeout-minutes` (26 jobs). Every job now does, at
about three times the longest run measured on 2026-11-16 (the last 10 PR runs, 8 pushes to main and 8 nights of
`ci.yml`, 12 runs of every other workflow; the job that had not run — `rollback.yml` — was
given their `deploy.yml` counterparts'), and never under 15 minutes. Longest measured: Deep rest 34 min,
Deep cesium 21, TLE refresh 21 (it waits for its pull request's CI), Regression 17, Browser rest 11, Gates 8.
Raise a limit when a real run approaches it, never to pass a hang.
`tests/ci-job-timeouts-checks.test.mjs` requires every job of every workflow to declare one.

### One boot per worker, and the three things a boot can be asked to be (suite-time-room)

`tests/helpers/app.js` (#R208) gives every test in a worker the SAME booted page and resets it before each
test. A spec that still takes the per-test `page` and boots for itself pays a whole application start per
test — **measured on 2026-10-03, 8–12 s of a loaded machine per boot, and in tests/r171.spec.js half the
file's time**. Twelve deep specs were moved onto the shared page that day (−538 s of the suite) with three
**worker-scoped options**, set once at the top of a file with `test.use({ … })`:

| option | what it changes | who uses it |
|---|---|---|
| `appUrl` | the URL the worker's page (and `freshPage()`) boots | `r184-satellites` (`/?rafshim=1`) |
| `appEngine` | `'cesium'` boots the second renderer in one load (`tests/helpers/engine.js`) | `r180/r181/r182-cesium`, `r184-cesium-fs` |
| `appView` | what the reset puts back: `'named'` (flat map over Tokyo — the 68 specs written for the fixture) or `'boot'` (the projection and camera **this page's boot** showed, recorded at the first reset) | every spec moved from per-test boots; the default with `appEngine` |

⚠ **A worker-scoped option is not the per-test context option the fixture's header warns about.** It is known
before the worker's page is built, so Playwright starts a worker per distinct value and the page really boots
with it. `viewport`, `deviceScaleFactor`, `colorScheme`, `storageState` set by `test.use` still configure only
the per-test `page` — a test that needs one keeps its own page.

⚠ **Why `'boot'` exists — measured, not assumed.** The named view is flat; the app boots on the globe, and on
Cesium `view.proj.flat` *morphs* the scene into Columbus view. Moved onto the shared page with the named view,
specs written against a fresh boot went red for the view alone: a 2,849 px sky-projection error, a zoom floor
of 1.2 where the boot gives 0, a Cesium bearing round-trip off by 176°, fitBounds leaving 9.5 % of its box off
screen. With `'boot'` each test starts from the view it was written against.

⚠ **What stays on its own page.** A test whose subject is a boot (launch screen, start-up camera, default
layers, errors raised while booting), a fresh profile (`app.freshPage()` — "silent by default", "off by
default"), a reload, a per-test context option, or a state it would leave for the next test (a basemap switch,
a catalogue group). And a test that was moved and **measured red** on the shared page goes back, even when the
cause was not isolated: `r180-cesium` ⑤, `r182-cesium` ⑤ ⑥, `r184-satellites` ② ⑦ and all of `r174`.
Where a moved test changes the page (terrain attached, gestures suspended, a second viewer built), it puts it
back after its readings — the readings are unchanged. The before/after table of every moved test is in
`dev-notes/2026-10-03-suite-time-room.md`.

## Requirements

- **Node.js ≥ 24** — the version `.nvmrc` pins, CI installs and `package.json`'s `engines`
  declares. ⚠ The floor was `>=20` until #R529, when `test:checks` became
  `node --test "tests/**/*.test.mjs"`: **Node 20 searches directories and does not accept a
  glob** (Node ≥21 does), so the declared floor had to become a version the command runs on.
- That is all. `npm ci` installs both halves of `package.json`: `dependencies` are the
  libraries the browser ships (MapLibre, Turf, TopoJSON, Supabase, KaTeX, html2canvas — all
  version-pinned, all bundled by Vite since #R175), and `devDependencies` are the build and
  CI tooling (`vite`, `@playwright/test`, `acorn`, `js-yaml`, and `esbuild` — Vite 8 no longer
  brings it, and it is still what minifies the CSS and what two node checks use to strip
  TypeScript / wrap an IIFE; Architecture.md §1.1 says why). The static server that serves
  the build output (`scripts/serve.mjs`) is still dependency-free.

## First-time setup

```bash
npm ci                                   # reproducible install from package-lock.json
npm run data:pull                        # the datasets kept outside git (data-assets.json)
npx playwright install --with-deps chromium   # one-time browser download
```

`npm ci` (not `npm install`) is what CI uses — it installs the exact locked versions and
fails if `package.json` and `package-lock.json` disagree.

## Run the tests

```bash
npm test                 # every declared check:* gate + node regression suite + hermetic browser suite
npm run check:static     # fast: syntax / JSON / YAML / merge-markers / secrets / assets
npm run test:smoke       # does the app boot + render its shell?
npm run test:qa          # IntMap's own in-page QA harnesses
```

**WHICH of these to run WHILE working** — the staged ladder (targeted checks during the edit,
the full `npm test` run left to the PR's CI rather than repeated locally, `test:deep` only when 3-D/physics were touched) is stated once,
in [`../.agents/rules/execution-strategy.md`](../.agents/rules/execution-strategy.md) §4. This
document owns *what each layer is*; that one owns *when a session runs it*.

**(#R196) `npm test`'s browser half runs through `scripts/run-tests.mjs`, not `playwright test`
directly.** It asks `scripts/shard-plan.mjs` — the same measured-time planner CI has used since
#R195 — for the spec files in longest-first order, runs the ordinary pool at two workers, and then
runs the specs marked `solo` in `tests/durations.json` (the `-cesium` family) at ONE worker, because
#R186 measured that contention is what those fail on. Same files, same config, same assertions; it
only changes the order and the width. If the plan cannot cover every spec that exists it says so and
falls back to a plain `playwright test` over the whole directory — never to a subset.

Override the width with `PW_WORKERS=<n>` when measuring the machine itself.

**(#R282 追記) The port follows the checkout, so you no longer have to remember `PORT`.** This used
to read «set `PORT` when another worktree already has a server on 4173» — an instruction nobody is
reading at the moment they type `npm test`, which is how it kept happening. With
`reuseExistingServer: !isCI`, two sessions on 4173 fail in two silent ways: the second run skips its
own `npm run build` and tests the FIRST one's `dist/`, or it dies mid-suite with
`net::ERR_CONNECTION_REFUSED` when the first takes the server down (measured: **2 failed / 25 did
not run**, on a tree whose own tests all pass — the same suite went **52 passed** on a private
port). `tests/helpers/session-seed.js` now derives it: a linked worktree's `.git` is a FILE, the
main worktree's is a DIRECTORY, so **the main worktree and CI keep 4173** and each worktree gets its
own stable port in 4174–4373. `PORT` in the environment still wins when you want to pin it.

**(#R415) …and a test that starts its own server asks the operating system, not the calendar.** The
rule above covers the ONE dev server Playwright runs; a Node check that spawns `scripts/serve.mjs`
for itself is a second question, and `tests/backend-serve-and-build-checks.test.mjs` #R208 ⑩ answered it with `4188` (and
`4189` for its path-traversal half) — numbers picked when it was written, and therefore the same
numbers in every checkout on the machine. Measured 2026-08-24 with forty-two worktrees live: the
second session to reach it found 4188 already LISTENING, the spawn died of `EADDRINUSE`, and fifteen
seconds later the test failed with «serve.mjs did not come up» in a tree whose own code was fine.
Deriving one more port per checkout does not fix it either — `npm test` runs the source half and
the browser half at the same time, so that number is the one this run's own dev server is holding.

So a test spawns with **`--port 0`** and reads the port back:
`serve.mjs`'s ready line names the port it actually **bound**, never the one it was asked for, so
`[serve] IntMap static server on http://127.0.0.1:<port>/` is the answer. **`tests/suite-hygiene-checks.test.mjs` (#R415)
① is the gate**: it walks every file under `tests/` and fails on a port a test picked for itself —
`--port <n>`, `PORT=<n>` in a spawned server's environment, `.listen(<n>)`, or a loopback URL with a
literal port. There is no exemption list.

Run a single test by title:

```bash
npx playwright test -g "map container"
npx playwright test tests/smoke.spec.js
```

Serve the app by itself (same as CI serves it — the **build output** at `/`):

```bash
npm run serve            # builds, then http://127.0.0.1:4173/
```

`npm run serve` still means "give me the real site on 4173" — it just runs `vite build` first.
Two shortcuts around it:

```bash
npm run dev              # Vite dev server + HMR, straight from the sources (no build)
npm run preview          # serve an existing dist/ without rebuilding it
```

Use `npm run dev` while editing and `npm run serve` when you want to see exactly what ships.
`file://` is still unsupported, and now doubly so: the entry is an ES module.

### Gating: the renderer contract, typed — `npm run check:types` (typecheck-gate)

**What it closes.** The two adapters behind `window.IntMapGeoEngine` — `makeMapLibreAdapter` in
js/geo-engine.js and `makeCesiumAdapter` in js/cesium-engine.js — were held together by a sentence in
Architecture.md §1.2 (「アダプタにだけ足したメソッドは静かに落ちる」) and by AST checks that compare the
capability *tables*, never the method *sets*. Measured when the gate was written: the adapters returned
156 and 142 members, 15 on the MapLibre side only and 1 on the Cesium side only, and nothing in the
repository said which.

**What it runs.** `node scripts/typecheck.mjs` → `tsc --noEmit -p tsconfig.json` (TypeScript pinned in
`devDependencies`; a file rather than a bare `tsc` because `scripts/ci-gates.mjs` refuses a gate that
does not point at `scripts/*.mjs`, and so that a missing install says so instead of looking like a regression). The contract
is declared in `types/geo-engine.d.ts`; both adapter factories are annotated `@returns` with it, the
facade with `GeoEngineFacade`, and the three capability tables with `GeoEngineCapabilities`. So:

| change | result |
|---|---|
| a method added to one adapter and not declared | excess property (TS2353) |
| a member declared required and missing from one adapter | missing property (TS2322 / TS2741), naming the adapter that lacks it |
| the facade calling an adapter method the contract lacks | TS2339 |
| a capability key in one table and not the type | excess / missing property |

A member only one engine has is declared in `MapLibreOnly` / `CesiumOnly`, so it is optional on the
type the facade sees; the facade feature-tests it (`A().x ? A().x() : fallback`).

**Who is checked.** `checkJs` is off. A js/ file is in the population when it carries `// @ts-check`
among its leading comments — no list anywhere else. `include` covers all of js/ only so that imports
resolve and types flow; an unchecked file reports nothing. The first population is where the contract
lives: js/geo-engine.js, js/cesium-engine.js, js/runtime.js, js/lazy-modules.js, js/chronos.js
(`window.IntMapTime` is typed by `types/chronos.d.ts`). `strict` is off (DECISIONS.md «型検査は段階的に»).
The globals a checked file reads are declared in `types/globals.d.ts`, and the part of `IM_HOST` it
reads in `types/im-host.d.ts`; neither may name what `check:surface`'s register does not
(`tests/typecheck-gate-checks.test.mjs`).

**Its regression test runs the compiler.** `tests/typecheck-gate-checks.test.mjs` copies js/ and
types/ to a temporary directory, confirms the copy passes, then applies one mutation at a time — a
method on the MapLibre adapter only, on the Cesium adapter only, a required member one adapter lacks,
a facade call the contract lacks, and `// @ts-check` added to an unlisted probe file — and asserts that
each one fails with a diagnostic in the file it should (about 10 s: six compiler runs).

⚠ **Not caught yet:** the facade calling an OPTIONAL member without the feature test. That needs
`strictNullChecks`, which on the current population reports 309 errors: 192 `possibly null` (TS18047,
142 of them `Cesium`, which is `null` until boot) and 16 on the facade's own guards (TS2722 — a guard
on `A().x` does not narrow the second call `A().x()`). Turning it on is a separate change.

### The renderer's internals, asked of the installed MapLibre — `tests/maplibre-6-migration-*`

MapLibre 6 moved or removed every renderer internal `js/geo-engine.js` stood on (`map.transform`,
`transform.getMatrixForModel`, `isEasing`, `transformCameraUpdate`, the underground correction —
all on the camera the Map now composes, or gone), and each failed SILENTLY: a missing field reads
`undefined`, a patch on the wrong object is never called. So nothing here reads a copy of the names:

* `tests/maplibre-6-migration-checks.test.mjs` — every method the adapter calls on the renderer's map
  (found by resolving each call's binding to `_m()` / `new maplibregl.Map`, so a JavaScript `Map`
  called `m` is not mistaken for it) exists on the INSTALLED `maplibre-gl`'s `Map.prototype`; the
  camera internals are reached only through `_cam` / `_tr`; `src/vendor.js` imports the namespace and
  hands `setWorkerUrl` the worker the build emits as an entry chunk of the SAME build (received from
  `virtual:maplibre-gl-worker-url`) before `window.maplibregl` exists, so the renderer and its worker share
  one `maplibre-gl-shared` chunk instead of shipping it twice.
* `tests/look-up-gesture-checks.test.mjs` — the one Camera internal the eye pivot overrides (named once,
  `_UG_NAME` in the adapter) exists in the installed MapLibre source the build compiles, answers with a
  transform, and is reached by `applyUpdatedTransform` before `transformCameraUpdate`. MapLibre 6.13
  renamed it; the drag specs that would have noticed are deep-tier, so this is the fast reader.
* `tests/maplibre-from-source-checks.test.mjs` — MapLibre is built from the TypeScript its package
  ships: the `maplibre-gl` alias is the installed package's source entry (`index.ts` under its `src`) and exports exactly the names
  the published renderer exports; that source is compiled with MapLibre's own class-field semantics
  (a field declared without an initializer is not a field — measured against the published dist); the
  chunk groups hold every package MapLibre reaches (discovered from the installed `package.json` files);
  the worker may evaluate the bundler's own runtime but still not a plugin's module it does not import;
  and a failed build reports its own error instead of the app-shell step's ENOENT.
* `tests/maplibre-6-migration.spec.js` — the running renderer: the transform the adapter reads IS the
  painter's; `isAnimating()` sees a `flyTo`; the worker is same-origin and tiles a GeoJSON source;
  a point in the air (`coords.projectAltitude`) lands on the pixels MapLibre itself draws for an
  elevated point (6.6's `symbol-height-offset`), flat, globe and mid-fade; IntMap's own elevated custom
  layer (the orbit layer; aircraft and the 3-D volume share `js/lifted-projection.js`) draws where
  `layers.projectMercAlt` picks, in the same three regimes; the globe hands over between
  z11 and z12; and the cockpit camera built through `camera.fromTo` puts the eye where it was asked.
* The specs that need the renderer's camera (`tests/r177`, `r178`, `r179`, `r203`) reach it through
  `tests/helpers/camera-ruler.js`'s `__mlCam()` / `__mlTr()`, which THROW when the internal moves
  again — under 6.x the old `m.transformCameraUpdate == null` passed vacuously.
* `tests/engine-cesium-input-checks.test.mjs` (#R182), `tests/shell-tiles-perf-checks.test.mjs` (#R230) and `tests/command-census-checks.test.mjs` (#R322) read 5.24's `dist/maplibre-gl-dev.js`, which 6.x
  does not ship — r322 ① then PASSED WITHOUT LOOKING behind its `existsSync` guard. They now evaluate
  the installed library (handler instances, `getMaxParallelImageRequests()`, `Style.prototype`'s setters
  and `GeoJSONSource.prototype.setData` on stand-ins) and, for the constants that live only in a
  module-scope `const`, read the TypeScript source the package ships under `src/`.

### Gating: the global surface — `npm run check:surface` (#R795)

**What it replaced.** From #R168 to #R795 `tests/r168-checks` #8 held `lines < N` over the app shell
(index.html + src/main.js + src/vendor.js + js/app-body.js + js/geo-engine.js + js/lazy-modules.js),
and twenty more tests held one — copies for the shell (r350, r479), for js/atlas-console.js (4,908 /
4,910 / 5,300 in nine files), js/app-body.js (4,400 in two), js/widgets.js (130) and the seven
index.html stages of #R162–#R169 (33,500 down to 6,200). Measured on the day they were retired: shell 8,049 / 8,050, atlas-console
4,906 / 4,908 — one and two lines of headroom, and eleven `import` lines in src/main.js carrying two
to five modules each "for the shell budget". A count of lines could not tell a feature that moved out
from a line joined to its neighbour, so it had stopped measuring what it was for.

**What it measures instead.** How much of the program reaches through one shared object:

- the members of `IM_HOST` in js/app-body.js (getter, setter, and any later `IM_HOST.x =`), and
  which of them are writable;
- every `window.NAME =` a js/ or src/ file performs (comments, strings, template text and regular-
  expression literals blanked first — by acorn's tokenizer, because only the grammar can tell a `/`
  that opens a pattern from one that divides; a file acorn cannot parse is an error naming it).
  `tests/stalled-fetch-and-surface-gauge-checks.test.mjs` holds the register equal to an AST walk of
  every `window.X =` assignment, and keeps the character loop it replaced as a mutant that must fail;
- which of those published names have **no reader** (`unread`): no occurrence other than their own
  assignment in the code of js/, src/, tests/, scripts/ or a top-level page (comments blanked, strings
  kept — an inline `onclick` is a reader), and not reachable by a program that enumerates window with
  a regular expression (Atlas's module catalogue, discovered from the source together with the entry
  points it demands). `tests/dead-code-removal-checks.test.mjs` holds the rule to fixtures;
- **the reach** (`reads`, module-graph): how many times js/ and src/ read each published name back off
  the global — `window.X`, `globalThis.X`, `self.X`, and the bare implicit global `X` in a file that
  neither declares nor imports it — by name. The window register cannot see this (one name read 1,800
  times is one name); it is the measure of how much of the program is still joined through the global
  rather than through `import`. 6,410 when it was introduced.

**One rule that is not a ratchet:** a name whose one publishing file also `export`s it has an import
edge, so a js/ or src/ module that still reads it off the global fails, with the command that moves it
(`node scripts/module-graph.mjs --migrate NAME --write`). Files that cannot take an `import` (a classic
`<script>`, a Worker's graph, a file no page module reaches) are exempt, and `--migrate` names them.

All four are held as **names** (the reach as name → count) in `tests/global-surface-baseline.json` and ratcheted both ways
(which `check:perf` no longer is — its ceilings are lowered by main's CI): a name that appears fails until it is accepted with `--update` (and named in
DEV-NOTES — that is the review of a new coupling); a name that is gone fails too, so the baseline
keeps asserting what it says (#R194). The diff it prints is the member, not the count.

```bash
npm run check:surface                       # compare with the baseline
node scripts/global-surface.mjs             # report
node scripts/global-surface.mjs --update    # accept the tree as the new baseline
```

**Companions retired to properties in the same round.** `tests/layer-boot-graph-checks.test.mjs` #R175 ③ no longer forbids an
unexported top-level declaration in js/ — `scripts/check-split-scope.mjs` measures the hazard that
rule stood for (a free identifier that resolves to nothing), and `scripts/export-readers.mjs` measures
"every export has a reader" with readers in js/, src/, scripts/ and tests/. `tests/news-module-split-checks.test.mjs` (#R168) #1–#3
read the shell with a parser: each factory instantiated once after the map exists, each shim a hoisted
declaration that forwards `this` and every argument, and nothing evaluated before a factory touching a
name it provides.

### Evaluating shipped code: import it, do not read it (module-graph)

A check that needs to run a js/ file **imports** it. `tests/helpers/import-module.mjs` (the implementation is
`scripts/lib/import-module.mjs`, which build scripts use too):

```js
import { importModule, swappable } from './helpers/import-module.mjs';
const M = await importModule('js/foo.js', {
  globals: { window: fakeWindow, document: fakeDoc },               // the browser the file runs in
  mocks:   { 'js/geo-engine.js': { IntMapGeoEngine: stubEngine } },  // one import edge of js/foo.js, replaced
});
M.foo(HOST);
```

- The file under test is **evaluated fresh** on every call; its own imports are the ordinary shared modules,
  as in the browser. `mocks` replace only the imports the file under test makes **directly**
  (`module.registerHooks`, synchronous and in-thread, Node 24). `swappable()` gives a stub whose behaviour
  a check can change between cases while the module keeps the one binding it imported.
- `globals` are installed on `globalThis` and **stay** for the rest of the check file — a module's functions
  read `window` when they are called. `window` defaults to `globalThis`.
- `requireModule(path)` and `langRegistry()` are the synchronous forms (Node 24 `require`s an ES module), for
  build scripts whose callers are synchronous.
- `tests/app-source.mjs`'s `asClassicScript` remains for checks that evaluate a **fragment** of a file; it
  binds each imported name to what the sandbox's `window` supplies (the compat publication) and drops
  `export`. Prefer `importModule` for a whole file.

`node scripts/module-graph.mjs` prints the graph's columns (files with import/export, window-only files, the
entry's lines, the registrations, the reads); `--plan`, `--export`, `--migrate` and `--entry` are the
migration's steps (`docs/architecture/03-files.md`, 「ファイル同士の結び方」).

### Gating: the startup budget — `npm run check:perf` (#R311)

`tests/atlas-vision-frame-size-checks.test.mjs` checks the first canvas copy for Atlas map and screen images at 4K, a portrait viewport with a renderer-size mismatch, and a small viewport. It also checks the native-density map share output.

Until this existed, **the only thing CI weighed was test TIME.** Not one byte of the deploy was
under a gate: `vite build` printed «Some chunks are larger than 3000 kB» on every run and exited 0,
which asserts exactly as much as printing nothing.

```bash
npm run build            # writes .perf/build-report.json as a side effect of building
npm run check:perf       # judge it against the measurement of main (asks GitHub through gh)
npm run perf:report      # the same measurement, printed, without judging
node scripts/perf-budget.mjs --base ref.json   # …against a `--report` JSON you name (no network)
node scripts/perf-budget.mjs --report          # print the measurement (what CI keeps from every push to main)
```

**It weighs the two halves of the bundle separately, and that is the whole point.** The largest
chunk in this repo is Cesium at 4.7 MB, and a MapLibre session never asks for it — a gate on "the
biggest chunk" would be loudest about the one number a default session does not pay, and silent
about a hundred kilobytes moving into the entry. `scripts/build-report.mjs` therefore DERIVES the
split from the graph the bundler (Rolldown, since Vite 8) finished with (the entry chunk of `index.html` plus the transitive
closure of its static imports = what Vite emits `modulepreload` for) rather than reading it off
filenames — plus the workers that boot path starts (a `?worker&url` worker asset, or an emitted entry
chunk an eager module names, with its closure; MapLibre 6's renderer worker is the emitted-chunk kind
today, and it is fetched and compiled before the first tile) — and judges EAGER, ASYNC (totals and
per chunk, so one feature cannot double while another that shrank hides it) and the `dist/` totals
each against its own ceiling.

**What a build is held to: the measurement of the main it was made on** (perf-reference-by-main,
2026-12-02). There is **no ceiling file**. Until then `tests/perf-baseline.json` held ceilings and a bot
(`perf-ceiling.yml`) opened a pull request after a push to `main` to lower them: 29 such pull requests in
November 2026, each a full CI lap, colliding with people who raised the same file. Nobody decided those
numbers — they followed the tree — so they were upkeep, not protection.

* **The reference is measured, not stored.** Every CI build on `main` uploads its `--report`
  (`perf-measured-<attempt>`, kept 30 days). `check:perf` asks GitHub (`gh`) for the first-parent commit of
  the tree it builds — in CI the commit API names the parent of the pull request's merge commit, locally it is
  `origin/main` — and downloads the measurement of the nearest `main` commit that has one. If newer commits
  had none (a bot merge made with `GITHUB_TOKEN` starts no CI run), the gate says so: what they added is the
  build's to explain.
* **A row fails when it grows past that measurement + the band** — `max(0.5 %, 2 kB)`, a count's band is 0.
  Shrinking, or moving inside the band, is green and writes nothing anywhere. Raising nothing, lowering
  nothing: nothing follows the measurement because the measurement *is* the reference.
* **A decision to grow is stated in the change**, without editing a shared file: `perf-growth: eager.raw,
  async.chunks.atlas-console` in the front matter of a `dev-notes/` entry the change adds (rows named as the
  failure prints them; the body says why). The deploy rows (`dist.total`/`data`/`assets`) are also allowed
  **exactly the bytes of shipped files the change adds to git** (`ownGrowth`: `vite.config.js`'s copy rule,
  `STATIC_ASSETS` less `STATIC_EXCLUDE`, counted from git and no build), so a data refresh — the weekly company
  batch, +1.3 MB — needs no statement and no bot edit; bytes git does not show still fail.
* **When there is no reference** (no `gh`, no network, no kept measurement within the last 100 `main`
  commits) the growth rows are **not judged and the gate says so** (`::warning` in CI); the rules that need no
  reference — the eager-locale rule and the declared boot plan — still fail. This is the first run after the
  change and a long outage of `main`'s CI; `--base <file>` judges against a measurement you name.
* `tests/perf-ceiling-no-bot-prs-checks.test.mjs` drives `judge()` with synthetic reports (growth in every kind
  of row and at the band's exact edge fails, a shrink or a declared row does not, a missing reference is said)
  and reads the CI wiring.

⚠ **A local measurement is of the tree CI measures — or it says it is not** (perf-measure-parity,
2026-10-02). A `pull_request` run builds `refs/pull/N/merge` («Merge <head> into <main as it is now>»,
the `HEAD is now at` line of every CI log), not the branch. Reproduced on #872: the branch head built
to eager brotli 1134.3 kB, the merge CI built to 1135.5 kB — CI's number to the byte. So `check:perf`
reads the commit in `dist/index.html`'s build stamp and asks git whether it is `HEAD` and whether
`HEAD` contains `origin/main`; a gap is printed under the verdict (`⚠ not the tree CI measures`), and
**`--update` fetches `origin main` and refuses to write a ceiling from such a build** — rebase
(`git rebase origin/main`, then `node scripts/merge-driver.mjs --finish`), rebuild, measure again.
The bound is the fetch: main can still move before CI runs. ⚠ **Line endings were suspected and are
not the cause of those rows** — the same commit built from a CRLF and an LF checkout gives
byte-identical eager and async halves (the bundler drops the carriage returns), equal to CI's. They
did reach `dist/` through the verbatim copies (121,742 bytes, 85,104 in `data/`), which is why
`.gitattributes` now says `* text=auto eol=lf`: a checkout holds the repository's bytes on every
machine (see «Determinism»). `tests/perf-measure-parity-checks.test.mjs` builds one commit from a
`core.autocrlf=true` clone and an LF clone through the real build-report plugin and asserts the same
`measureFrom()` and the same `dist/` — and that without the declaration they differ.
⚠ **`requests` and `modules` are counts, not bytes: their band is zero.** A byte-sized slack
swallows them whole — `6 > 6 + 2048` is false for every value a count can take — so both rows would
have sat in the table looking gated while being incapable of failing. One more fails the pull
request; one fewer is green.
`tests/perf-startup-and-cache-checks.test.mjs` (#R311) drives `judge()` with a synthetic build report.

⚠ **The byte gate says THAT the entry shrank, not WHICH module left it.** A module that
`js/lazy-modules.js` fetches on demand stays out of the entry chunk only as long as nothing in the
entry's STATIC import graph reaches it — a sibling that imports it with a plain `import` pulls it back
with no change to `src/main.js`. `tests/startup-lazy-layers-checks.test.mjs` asks that of the real
graph for every `LAZY_REGISTRY` entry (parsed imports from `src/main.js` outward), runs the
eager-row / lazy-body rule (`lazyBody`) and the space facade, and — when a fresh
`.perf/build-report.json` is present — checks that the build agrees (skipped with the reason when
the report is missing or older than the files it would judge).

**What is deliberately NOT in this gate:** first map pixel, interaction-ready, long-task counts and
heap. Those need a browser and are genuinely noisy, and a flaky gate in front of every push teaches
people to re-run it rather than read it. Bytes are deterministic — the same tree gives the same
numbers — so bytes stand in front of every push and the runtime numbers are measured with the
instrument below. ⚠ That instrument needs `.frame-cache/`, which is gitignored and holds recorded
third-party tiles, so it is a LOCAL measurement: a CI runner with an empty cache would block every
external request and measure a map that never drew. ⚠ **Not measuring in CI is not the same as not
judging:** the committed record of the finger phases IS judged here — see «the phone's smoothness» below.

### Gating: what a PHONE reads before it can be touched — the boot plan (mobile-performance)

`js/boot-stage.js` declares, for every shipped file the start-up path can reach, **who reads it and
when a phone does**: `boot` (while the launch screen is up), `settled` (after it lifts, one read per
idle period, in the order asked) or `need` (only when a reader asks). Every other device reads every
row at `boot`, so a desktop starts as it did. `check:perf` judges the declaration from two sides,
offline:

* **complete** — every `data/…` string literal in every source module of the EAGER graph (comments
  stripped by `scripts/code-only.mjs`) must match a plan row; a row that names no file in `dist/` fails
  too (`shipped: false` states a file the code names and the site does not ship);
* **a ceiling** — the bytes and count of the rows a phone reads at `boot` are rows `phone.bytes` /
  `phone.requests`, ratcheted like `eager.*` (`requests` is a count: band 0).

What a static gate cannot see — that a `settled` row really is read after the launch screen lifts — is
measured, not gated: `node scripts/frame-profile.mjs --boot --detail` prints every request a phone
started before the ready mark (on the PAGE's clock — the harness's wall clock lags by its polling) and
lists, under PLAN, each undeclared `data/` read and each row read earlier than its stage.
The runtime numbers (interactive time, long tasks, the share of frames over 16.7 ms while a finger
moves the map) are written by `frame-profile.mjs --boot --ledger` and `mobile-trace.mjs --ledger` into
`tests/perf-phone-ledger.json` with the commit and profile they were taken on; `check:perf` prints
them beside the gated rows and says when they were measured on another tree.

### Gating: the phone's smoothness under a finger — `npm run check:smoothness` (mobile-smoothness-gate)

Until 2026-12-03 the finger phases were printed by `check:perf` and judged by nobody — a finger pan recorded at
44.6 fps, 19.9 % of frames repeating a refresh and an 83 ms worst frame obliged nobody to act. Now
`pan-touch`, `pinch-touch` and `pan-alerts-city` are held to ONE set of limits, `SMOOTHNESS` in
`scripts/smoothness-check.mjs` (each limit carries its observation, when it lapses and that it is the canonical
copy), in two places:

* `node scripts/mobile-trace.mjs --cpu 4 --engine chromium` judges the **median of the reps** it just measured
  (every rep is printed beside it, with the frame intervals binned by refresh and the min / max over the reps)
  and **exits 1** when a phase is over;
* `npm run check:smoothness` judges the committed RUNNER record (`interactionRunner` in
  `tests/perf-phone-ledger.json`) and is **red** when a phase is over. A record that is missing, not of the phone
  profile (390×844 · DPR 3 · iPhone UA · Chromium · CPU ×4), not taken on the runner, or of another commit is SAID
  to be so — «not measured here», which is neither a pass nor a failure. `check:perf` prints the ledger and does
  not judge it.

**Where the verdict is measured.** MEASURED 2026-12-03 on the development machine (shared with other sessions'
builds): the same code's `pan-touch` median moved between 7.1 % and 47.7 % frames repeating a refresh from one
run to the next, so a local run is used for ATTRIBUTION (which function costs what — `--attribute`,
`--verify`, `--no-ping`) and written to the `interaction` section, which is never judged. The verdict is
taken on GitHub's runner by `.github/workflows/mobile-smoothness.yml`
(`gh workflow run mobile-smoothness.yml --ref <branch>`, `-f reps=N`, default 5): build → one `--record`
pass that fetches the third-party bytes live → the judged pass replaying them → the per-rep values, median,
min / max and verdict in the job summary, and the trace JSON, the logs and the ledger with its
`interactionRunner` record as the artifact. The runner has no GPU: WebGL is SwiftShader, and the record says
so (`profile.renderer`, `profile.software`) — which is why the judged quantity below is one the renderer cannot move.

Runtime changes in a pull request trigger this measurement automatically. The receipt binds the measured
inputs to a Git tree fingerprint. The measurement job runs `node scripts/smoothness-check.mjs --require-current`
so an old receipt cannot supply its verdict. Changes confined to documentation do not trigger another measurement.

**A required gate.** `check:smoothness` is declared, so both runners (`scripts/ci-gates.mjs`, `npm test`) run it
and its red is the run's red. It was `NOT_YET_REQUIRED` (`scripts/gate-universe.mjs`, a table of reasons each with
a removal condition) until the runner measured every finger phase inside its limits (run 47174113237, 5 reps).

**What is judged: the app's main-thread work per finger move.** The runner measured (run 47146411395, 5 reps) every
finger phase at 2.7–4.7 fps with `busy>2` ≈ the wall clock — the software rasteriser, not the app; no app reaches
55 fps there. So the frame numbers (`fps`, `missedVsyncPct`, `worstFrameMs`, `latP95`, `over16_7Pct`) are recorded
and printed and judged nowhere, and the limits are on what the renderer cannot move:

* `mainMsPerMove` **≤ 10 ms** — per move: the app's JavaScript (every `touch*` listener, MapLibre's input handlers
  included; the map's camera / render event listeners; `IntMapRuntime.frame` tasks — timed once however nested, by
  `scripts/trace-probe.js` `S.app`), minus the forced style / layout inside it, plus ALL the style recalculation
  and layout of the gesture's window from Chromium's own counters (`RecalcStyleDuration` + `LayoutDuration` over
  CDP). The window closes two frames after the finger lifts. 10 ms is RAIL's share of a 60 Hz frame for the page
  (the browser keeps about 6 ms).
* `appMsP95PerMove` **≤ 16.7 ms** — the app JS charged to one move, 95th percentile: no single move may take a whole
  frame by itself.

Painter work, texture uploads and the GPU are outside both by construction. The forced-layout counts
(`rectPerMove`, `stylePerMove`) and times are recorded beside them for attribution. `--ledger` refuses to write a
run that is not the phone profile.
`tests/mobile-smoothness-gate-checks.test.mjs` holds the judgement (over → red, missing / other profile /
other host / other tree → said), the runner record's section, the workflow's shape and the NOT_YET_REQUIRED
table, without a browser.

### Gating: the other half of the deploy — `npm run check:assets` (#R322)

The budget above weighs what the bundler produced. That is the smaller half: JavaScript is 12.5 MB of a
105.7 MB deploy and `data/` alone is 55.8 MB, copied whole by `vite.config.js` and never seen by the
bundler. So `check:perf` can say a chunk grew and cannot say that a file in `data/` had stopped
being fetched a year ago.

```bash
npm run build            # dist/ has to exist
npm run check:assets     # the gate
node scripts/asset-report.mjs --json .perf/assets.json   # the whole classification, per file
```

**Every shipped file is matched against the strings the source actually contains** — `js/ src/ css/
*.html sw.js`, plus the small manifests under `data/`, because several of the largest rasters are
never named in JavaScript at all (`js/precip-annual.js` reads `mercator.file` out of
`data/precip-mm.json`; `js/vs30-mask.js` reads `phone.file` out of `data/vs30.json`). A name that is
only ever *computed* — `'data/planets/' + id + '.jpg'` — is recorded as `prefix`, its own class, and
never as «unreferenced»: a search that cannot see a concatenation has to say so rather than report
an absence it did not establish.

It fails on three things: a file nothing in the repository names, the same payload shipped twice
outside the allowlist, and a file over the per-file ceiling with no reason recorded. ⚠ **The
allowlist holds reasons, not names** — the Cesium SDK builds its own runtime URLs from
`CESIUM_BASE_URL`, and the KaTeX and Inter faces exist twice on purpose because the four standalone
shells are not part of the bundle and cannot reach a content-hashed asset.

### Measuring, not gating: `scripts/frame-profile.mjs` (#R209)

Frame time and start-up are MEASUREMENTS, so they are a standalone runner rather than a spec file —
a spec would join the tier lists, the shard plan and the 5,201 s budget, and a budget is the wrong
thing to put on a stopwatch.

```bash
npm run preview &                                              # serve an existing dist/
node scripts/frame-profile.mjs --boot --record                 # once, to fill the replay cache
node scripts/frame-profile.mjs --boot --net fast4g             # start-up, iPhone-13 profile, CPU/4
node scripts/frame-profile.mjs --sweep --sat                   # frame time over a zoom + hover sweep
node scripts/frame-profile.mjs --boot --desktop --cpu 1        # …or the desktop profile
node scripts/frame-profile.mjs --boot --detail                 # (mobile-performance) + requests before ready, the boot plan, long frames by script
node scripts/frame-profile.mjs --boot --ledger                 # …and write the phone's boot numbers to tests/perf-phone-ledger.json
node scripts/frame-profile.mjs --mem --cycles 10               # heap/nodes/listeners over open-close cycles
node scripts/frame-profile.mjs --commands                      # (#R322) renderer commands per phase
node scripts/frame-profile.mjs --commands --skip sourceData    # …the other arm of the same build
npx vite --port 5311 --strictPort &                            # …and attribution needs the DEV server
node scripts/frame-profile.mjs --attribute --base http://localhost:5311
```

Every external request is answered from `.frame-cache/` (gitignored), so two runs replay identical
bytes and the only thing on the clock is the app. Three rules the file enforces because three rounds
were misled without them:

* **the first two reps are discarded** — a cold cache costs a whole vsync quantum, and a rebuild
  whose chunk hashes changed IS a cold cache (this round nearly recorded an 8.0 s start-up that was
  4.7 s once the new hashes were in it);
* **mean and p95, not the median** — a frame either makes the vsync deadline or waits for the next
  one, so the median can only take the values 16.7 / 33.3 / 50.0;
* **a mobile User-Agent, not just a 390×844 viewport** — the gazetteer's 12,000-row cap, the
  satellite tile caches and the image-concurrency cap are all gated on the UA, so a viewport-only
  profile silently measures the desktop code path.

A/B comparisons must alternate (ABAB…) and report the median of the PAIRED differences, with an
A-vs-A null run to establish the noise floor: #R206 watched a control leave at 24.4 ms and come back
at 20.8, which is larger than most of the effects being looked for.

(#R311) three things it also reports now, because none of them was visible before:

* `--boot` separates **first map pixel** from **interaction-ready**. The launch screen covers the
  map until `__imBoot` (index.html) decides the app is up, so "first draw" is not "usable" — the
  gap between them is where a start-up regression hides. It also prints `__imBoot`'s own milestones,
  the long tasks (`≥50 ms` / `≥100 ms` / max / total) and the heap after a forced collection.
  ⚠ the long-task observer is installed with `addInitScript`, i.e. **before the first script**:
  `longtask` entries are not retained the way marks are, so an observer created after boot reports
  zero for a boot that froze the main thread for a second.
* `--mem` answers 「10回開閉してもヒープが一方向に増え続けないか」. It drives the app through
  `window.IntMapOS.exec` — the same commands the buttons and Atlas run, never a private entry point
  — and reports heap, DOM nodes and listeners after each cycle, each preceded by a real GC. The
  verdict is the SLOPE over the second half: the first cycles legitimately fill caches a re-open is
  supposed to reuse.
* `--attribute` gives **self time per `js/` file** over the boot, from a CPU profile.
  ⚠ **point it at the dev server.** In a production build every `js/` file is inside one hashed
  chunk, so every sample says `main-XXXX.js` — true and useless. Dev serves each module at its own
  URL, which is what turns a sample into a file name. That makes it an ATTRIBUTION instrument, not
  a timing one: dev is unbundled and unminified, so the RANKING transfers and the milliseconds do
  not, and must not be quoted as production numbers.

### How the map MOVES — wheel, drag, finger: `scripts/map-motion.mjs`

The space explorer's map round-trip in `tests/r203.spec.js` also exercises both mouse buttons. It checks that a right drag turns the view from the same observing position and a left drag moves the observer around Earth.

The frame rate says how often the map is drawn; it does not say whether each frame moved the camera
by the right amount. This instrument measures both, from inside the page
(`scripts/map-motion-probe.js`), under real input at a steady 60 Hz (CDP, issued on a spun clock and
not awaited one by one — awaiting each round trip paces the input by the machine's load):

```bash
IM_SOURCEMAP=1 npx vite build                 # a build whose stacks can be named (then copy dist/ aside)
node scripts/map-motion.mjs --dist <before>,<after> --reps 3 --json out.json   # ABBA, same minutes
node scripts/map-motion.mjs --dist dist --profile mobile --only pan,pinch --trace
```

Per gesture (desktop: 8+8 wheel notches, a released drag, a double click, a globe-scale wheel;
phone 375×812 touch: pan + flick, pinch, double tap): frame interval p50/p95/max and hitches;
**evenness** (mean frame-to-frame change of camera speed over the mean speed) and **glide start**
(the first moving frame after release over the drag's speed); long tasks and long-animation-frame
scripts (mapped to source files); JS time in renderer-event, DOM-input and animation-frame callbacks
**by the file that registered them**; symbol placements, label flips and blinks (hidden and shown
again within 600 ms); tile waits; `<html>`/`<body>` class/style writes; and **what the reader sees of the
tiles** — every frame, each IDEAL tile of every drawn tiled source (what `TileManager._updateRetainedTiles`
was handed) is sharp (has data), blurry (a loaded ancestor stands in) or blank, reported as shares while
moving, the time from the camera stopping to no blank / all sharp, the blank·ms and unsharp·ms areas, and
which sources they came from. Each rep goes `REP_SHIFT_DEG` (9°) of longitude further, so no rep is
answered by the previous one's tile cache. `--setup "<js>|||<js>"` runs one expression per arm after boot,
for the A/B of a switch inside one build (e.g. `IntMapSatProto.setZoomGate(false)`). Every line carries the
machine's CPU busy share over the span, because frame times from a saturated machine are not
comparable with a quiet one.

⚠ **Real time needs a GPU** (`--use-angle=d3d11`, as the other instruments here). On SwiftShader a
frame takes 50–100 ms and the trajectory describes the frame clock. So the gate,
`tests/map-motion.spec.js`, runs the trajectory assertions in the **renderer's time**
(`virtualRun`: `maplibregl.setNow` frozen and advanced 1000/60 ms per step, input delivered at its
own time, one real frame per step) and keeps only COUNTS (page writes, placements per moving frame)
in real time. It never waits for the map to go `idle` (with the network blocked that took up to 12 s per
gesture, and nothing it asserts is about tiles): it waits for the app's own milestones once
(`__imBootStage.interactive()` / `settled()`), places the camera and draws a frame, and each describe is
`serial` so its tests share one boot. `tests/map-motion-checks.test.mjs` re-reads the renderer internals the motion work
relies on from `node_modules/maplibre-gl/src`, so an upgrade that changes them fails by name.

### Measuring the ENGINE, not the phone: `scripts/mobile-trace.mjs` (#R387)

Everything above is Chromium. `frame-profile.mjs` sets an iPhone 13 user-agent, a 390×844 viewport
and DPR 3, and throttles the CPU 4× — an **iPhone-shaped Chromium**, which is not an iPhone. The two
costs the mobile corpus keeps landing on (MapLibre label placement, and native image decode + GPU
upload) are exactly the two whose implementations differ most between Blink and WebKit, so "the
engine is not the variable" was the one assumption never tested.

A real iPhone cannot be reached from this machine (Windows, no Safari, no device bridge). What can
be held constant is everything except the engine:

```bash
node scripts/mobile-trace.mjs --engine chromium --record   # once, CHROMIUM ONLY: fill the replay cache
node scripts/mobile-trace.mjs                      # chromium + webkit, 3 reps each
node scripts/mobile-trace.mjs --engine webkit --reps 1
node scripts/mobile-trace.mjs --cpu 4 --engine chromium   # the historical throttled profile
node scripts/mobile-trace.mjs --verify             # + the CDP sampler cross-check
node scripts/mobile-trace.mjs --attribute --reps 1 # + WHO asked for each layout read
node scripts/mobile-trace.mjs --cpu 4 --engine chromium --ledger   # (mobile-performance) finger phases → tests/perf-phone-ledger.json (exit 1 when over SMOOTHNESS)
node scripts/mobile-trace.mjs --cpu 4 --engine chromium --no-ping # (mobile-smoothness-gate) without the probe's ping loop: busy/blocking unmeasured
```

One continuous trace per rep — **boot → settle → pan-first → zoom-first → warm-up → pan-warm →
zoom-warm → zoom-back → pan-touch → pinch-touch → weather-on → pan-weather → alerts-on → pan-alerts
→ zoom-alerts-city → pan-alerts-city** — with main-thread SELF
time in eight buckets: `placement` (`Style._updatePlacement`), `render` (`Painter.render`),
`mapRender` (`Map._render`), `texUpload`, `bufUpload`, `decode`, `workerPost`, `workerRecv`.

⚠ **`--cpu` defaults to 1 here, and that is not an oversight.** CPU throttling is CDP, and CDP does
not exist in WebKit; throttling one arm and not the other would compare two different machines. The
historical ×4 Chromium numbers stay where they were measured. **A number from this script is an
engine comparison on desktop silicon, not a phone number.**

⚠ **`pan-touch` / `pinch-touch` / `pan-alerts-city` are driven by a REAL FINGER, and the rest are
not.** Every other phase moves the camera through `IntMapGeoEngine.camera` — the right answer for a
synthesised MOUSE, whose events never reach MapLibre's handlers — and a camera command produces no
`touchstart`, no `touchmove` and no pinch recognition. So until these phases existed, the app's own
touch handlers had never once been invoked by any instrument in this repository, and neither had
MapLibre's; two hot paths on the input route contributed exactly zero to every mobile number here.
These three send `Input.dispatchTouchEvent` (trusted touch, viewport coordinates taken from the
canvas's own box) and report two numbers the other phases cannot produce:

| column | what it is |
|---|---|
| `rect/move`, `style/move` | `getBoundingClientRect` / `getComputedStyle` calls **per touchmove**. `fps` cannot tell a forced synchronous layout from any other millisecond; this can. The budget is "≈ 0 on the input path" |
| `lat p50 / p95 / max` | touchmove → the frame that answers it, in ms. 「指に付いてこない」 stated as a measurement |

⚠ **A COUNT WITHOUT A CALLER IS A NUMBER NOBODY CAN ACT ON — `--attribute`.** `rect/move` did its
job (9.59 → 7.47 when the app stopped measuring the canvas per touchmove), but the wrapper counts
CALLS, not CALLERS, so the remainder had to be attributed by reading somebody's source and believing
the reading. `--attribute` captures the first three page frames of every rect/style call in a touch
phase and prints a **WHO ASKED** table under the REAL TOUCH one:

```
WHO ASKED · chromium rep1 pan-alerts-city   (top 7 sites of 6224 calls)
      3045  rect   /assets/main-*.js:291:106702  ← …:291:106596  ← …:291:181435
      3045  rect   /assets/main-*.js:291:106702  ← …:291:106596  ← …:318:6500
       108  rect   /assets/maplibre-gl-*.js:5:356609  ← …
```

Against a production build the frames are `file:line:column` of the minified bundle, so the RANKING
is what transfers; the source is identified by slicing the bundle at that column. ⚠ **Off by default
and it has to stay off**: `new Error().stack` per call costs far more than the call it measures, so
an `--attribute` run's `lat` / `busy` / `fps` are the instrument's numbers. Only the counts transfer,
and the printout says so.

⚠ **CHROMIUM ONLY.** CDP does not exist in Playwright's WebKit, so those phases are ABSENT from the
WebKit arm and reported as absent — never as a cost of zero. `pan-alerts-city` falls back to a
camera-driven pan there and says so in its `note`.
⚠ **`zoom-alerts-city` + `pan-alerts-city` exist because a whole-world pan is not the reported
gesture.** The wide `pan-alerts` is kept unchanged beside them so the two are comparable.

Four things it does that no earlier instrument here did:

* **Self time, not inclusive time.** `Map._render` calls `Painter.render`, which calls `texImage2D`.
  A one-entry-per-nesting-level stack pauses the parent's accumulator on enter, so the buckets are a
  real decomposition and can be compared against the total. `tests/process-mobile-trace-instruments-checks.test.mjs #R387 ①` pins every bucket
  of a synthetic frame to the millisecond.
* **A long-task equivalent that exists in WebKit.** Safari has never shipped the `longtask` entry
  type — `frame-profile.mjs`'s observer is inside a `catch` that silently produces no number there.
  A `MessageChannel` ping loop re-posts to itself as fast as the task queue allows, so the gap
  between two ticks IS the block. MEASURED — both engines, 390×844, each primitive driven in a
  continuous loop for 800 ms — `MessageChannel` does a round trip in **0.008 ms** (Chromium) and
  **1.167 ms** (WebKit); `setTimeout(0)` takes 6.2 / 15.1 ms and `rAF` 16.3 / 16.6 ms. It is the
  right primitive in both, by two orders of magnitude.
* ⚠ **`busy` is accumulated, never inferred — and both attempts to infer it were wrong by the whole
  column.** The idea was `busy = wall − pings × tick0`, with `tick0` the loop's own idle cost.
  Estimating `tick0` from a quiet `about:blank` gives 0.011 ms in Chromium and **50 ms** in WebKit
  (a page Playwright is not driving gets throttled), and 50× too large drives busy to zero.
  Estimating it from the run's own smallest gap gives Chromium **0.100 ms against a 0.013 ms mean**
  — `performance.now()` is quantised to 0.1 ms there, so the "floor" is the *clock's* resolution,
  not the queue's; that charged 7,011,938 × 0.1 ms = **701 s** of instrument overhead against a 90 s
  run. So the probe adds up the time spent in gaps **longer than 2 ms**, which clears both engines'
  floor and needs no calibration. ⚠ That makes `busy>2` a **floor**: work finishing inside 2 ms is
  invisible to it, and the buckets may legitimately exceed it (reported as `overAttributed`, never
  clamped silently). **The bucket columns have no such limit** — they are wrapper measurements.
* **A hook that did not attach is reported ABSENT, never as 0.** Every wrapper records itself only
  when the property was really replaced, and `attachMap()` returns which of the three MapLibre hooks
  took. A minifier that started mangling `_updatePlacement` must show up as a missing hook, not as
  label placement costing nothing.

What is **Chromium-only**, and printed as `—` rather than 0: heap / nodes / listeners (CDP
`HeapProfiler` + `Performance.getMetrics`), CPU and network throttling, the `longtask` observer, and
the sampling profiler. **GC time is unavailable to page script in both engines**, so it is not in any
bucket and is not folded into `other`. **Worker-side work is also outside every bucket** —
`addInitScript` does not reach a dedicated worker's global scope, so the decode that
`src/sat-worker.js` does, and everything MapLibre's own workers do, is invisible; what is measured is the main thread's
half of the exchange (`workerPost` is the structured clone, paid synchronously by the caller).

⚠⚠ **THE WEBKIT ARM IS NOT YET USABLE, AND THE REASON IS NOT KNOWN.** MEASURED, same page, same
viewport, same UA, over seven runs: WebKit reached `ready` **twice** — 25,226 ms and 27,060 ms, both
with `--record` on — against **13,283 ms for Chromium under the identical script**. The other five
runs never reached `ready` (108,556–144,087 ms) and afterwards **the page stopped answering the
protocol entirely**: a bare `page.evaluate(() => 'yes')` never returns.

Two explanations were tried and both were **wrong**: `context.route()` interception is not it (the
intercepted arm is the one that completed), and blocked uncached requests are not it either (the
last failing run recorded **18 replayed / 0 missed / 0 blocked**). So: the Chromium numbers (recorded
in `DEV-NOTES.md` under #R387) are real, the WebKit twelve-phase table does not exist yet, and
**nobody should write down a cause for this until one is measured.** What is established is that WebKit finishes the boot in ~27 s when
every request is answered — about **2× Chromium** on the same machine in the same minute.

⚠ The harness no longer waits in silence for it: `--phase-timeout` (default 150 s) covers every
protocol call in a rep, a tripped deadline ends that rep with a named error, and the run reports
`N rep(s) lost` and tabulates whatever survived.

⚠ **Playwright's `waitForFunction` polls with `requestAnimationFrame` by default, and rAF is the one
primitive that effectively stops in a WebKit page nobody is driving** — one frame in 600 ms, against
60 fps in Chromium. A six-second settle sat there for eleven minutes before this was found. Every
waiter in this harness uses `polling: 500` and a hard `Promise.race` deadline on top.

⚠⚠ **`weather-on` measures switching the wind layer on — NOT the ECMWF field decode, and the run
says so.** The field is a set of large HTTP Range requests against Open-Meteo's `.om` files;
`route.fetch()` gives up on them at 20 s and writes the failure into the replay cache, so every
later run replays *that*. MEASURED: two recording passes, the second after purging every failure the
cache had memorised, both waited **187 s** and both ended `field:false`. The wait is therefore capped
at a bounded 25 s, identical in both engines, and the phase reports **`field`** (is the sampler
there) and **`windLayers`** (does the renderer actually hold wind layers) separately. The downstream
taint is keyed on `windLayers`, not on `field` — #R353's rule that the question is what the renderer
has, not what the source intended. #R325's 1,190 ms colour-raster step is a different measurement,
taken against a live network.

⚠ **A cached failure is sticky.** `blocked` in the summary line counts requests answered by a
`{"failed":true}` cache entry as well as ones aborted for being uncached — one run showed
**422 blocked over 15 distinct poisoned URLs**. If a run's `blocked` count is large, delete the
failed entries from `.frame-cache/` and re-record; nothing in the harness retries them on its own.

⚠ **Driving a layer on is three routes, and the result says which one it took.** `el.click()` is the
reader's own path and is tried first, but the layer rows cancel the click, so the run falls back to
`IntMapOS.exec('layer.on')` **without awaiting it** — awaiting hangs the harness, because the alert
layer's command never settles when a request it starts cannot be answered — and finally to setting
`checked` and firing `change`. Each route is followed by a bounded poll, and **a layer that never
went on is reported `ran:false`, not as a phase that cost nothing** (#R322's rule). The first run of
this instrument drove `dl-ec-wind`, which is the id of a preview *canvas*, and `dl-alerts`, which
does not exist; the real ids are `dl-wind` and `wp-dl-alerts`.

### Every layer under the same finger: `scripts/layer-sweep.mjs` · `scripts/view-matrix.mjs` (#R512)

`mobile-trace.mjs` measures the two layers a report named. These two borrow its harness — boot,
context, replay cache, the CDP finger, the snapshot arithmetic are **imported, not copied**, so a
busy millisecond here is the same millisecond there — and ask a wider question.

```bash
node scripts/layer-sweep.mjs --cpu 4 --record            # every box in #layer-dropdown, one at a time
node scripts/layer-sweep.mjs --only wp-dl-alerts,dl-planes,beta-dl-* --idle 5000
node scripts/layer-sweep.mjs --with wp-dl-alerts        # the marginal cost of each layer ON TOP of alerts
node scripts/view-matrix.mjs --cpu 4 --reps 2 --record  # vector/satellite × flat/globe + the antimeridian cell
```

**`layer-sweep`** walks `#layer-dropdown input[type=checkbox]` — the one registry every reader of
the layer list uses (Atlas, favourites, session tabs) — so a layer added next round is swept next
run. ⚠ Not `input[id^="dl-"]`: that spelling keeps 44 of the 163. Each row is **flip → idle window →
finger pan + pinch → flip back → post window**, and it reports three things the finger alone cannot:

| column | what it is |
|---|---|
| `Δbusy`, `fps`, `worst`, `placemt`/`render`/`decode` | the gesture with the box flipped, against the most recent baseline. A `+` row was switched ON (Δ = what it adds); a `−` row is ON by default and was switched OFF (Δ < 0 = what the default map pays for it) |
| `idle f/s`, `sd/s`, `setD/s` | fetch **attempts**, `styledata` events, `GeoJSONSource.setData` calls per second **while nobody touches the map**. A layer that keeps the style busy at rest is the #R499 shape — a retry loop that turns at microtask speed when a feed does not answer — and it is caught by a counter, not by a thumb |
| `after-off` | the same counters after the box is unchecked. A layer still fetching or mutating the style after OFF is a leak |
| `unpainted` | the box is checked but `__imLayerPainted` says nothing reached the renderer (#R353's rule: the box is the app's opinion) |

⚠ **The baseline drifts, so it is a median of three and is taken again every `--rebase` rows** (12):
on the smoke run a single baseline read 6,962 ms and the third row 2,867 ms with *less* on, because the
default map was still decoding while the baseline was taken. Every row records `baselineAt`. The
floor — every app layer hidden through the engine, basemap and UI only — is measured **last**, in the
warmest browser of the run, beside one more baseline. ⚠ Boxes are driven by `checked` + `change`,
which is exactly what `IntMapOS.exec('layer.on')` does; never `el.click()` (the dropdown cancels it in
the capture phase) and not through the command either (measured: a 3 s poll per flip that fell through
to the same `change` anyway).

**`view-matrix`** puts the identical finger on four maps — `{vector, satellite} × {flat, globe}` —
switched through the app's own commands, and on a fifth that is a known renderer defect:
maplibre-gl-js#7672 (globe, pitch ≳ 40°, zoom > 5, looking across the date line collapses to
single-digit fps in a bare map). Satellite-only fast → symbol placement; flat-only fast → the globe
renderer; both slow → pixel fill / UI composite / the touch path; the fifth cell alone slow → the
renderer, and the answer is a version, not an optimisation.

Both are Chromium-only (the finger is CDP), both print **a ranking on desktop silicon, not a phone
number**, and both need `--record` on a checkout whose `.frame-cache/` has not seen the layers'
bytes yet — a blocked miss measures a layer without its data.

**`scripts/phase-profile.mjs`** answers the question the buckets leave open — *which functions* make
up `other`. Same boot, the layers named by `--with` switched on, the camera taken to `--zoom`, and the
CDP sampling profiler run across one small finger pan (or, with `--rest <ms>`, across that many
milliseconds of nobody touching the map). Self time by file and by function, with the bundle
offset. ⚠ Against a minified build every name is one letter: build once with
`npx vite build --minify false --outDir dist-dev` and pass `--dist dist-dev`.

⚠ **An A/B arm has to be asked whether it is drawing the same thing before it is asked how fast.**
The first MapLibre 6.7 arm reported 60 fps in every phase and half the busy time — and had drawn no
tile at all: the 6.x worker is loaded as a real URL beside the bundle, Vite does not emit it, the
request 404s, and a map without a worker is the fastest map there is. `queryRenderedFeatures().length`,
`__imLayerPainted(id)`, the visible-symbol count and a screenshot come first; `fps` comes after.

### On-demand modules (#R209)

`tests/foundation-result-integrity-checks.test.mjs` fails a required module, recovers it, then queries the shipped company footprint concurrently. It checks readiness and counts actual requests for the footprint.


**Sixteen** feature modules are no longer in the boot bundle; `js/lazy-modules.js` fetches them when
the user reaches for the feature. Two suites guard that, and they guard different things:

(#R209 moved eight, #R224 the Atlas kernel, #R291 the directions panel, and #R311 six more —
data centres, the aircraft card, the 3-D volume tool, the country comparison, live satellites and
the satellite panel. ⚠ `js/analysis-panels.js` was a candidate and could not be one of them AS A
FILE: measured, two of its five factories build Layers-panel buttons — `#btn-correlate` and
`#btn-edu` — at boot, so deferring the file would take two buttons off the panel. #R322 split it by
what RUNS at boot instead of by feature: the shell keeps the registrations, the buttons and the
listeners, five implementations went behind the loader, and the rule is intact — a module may be
deferred only when nothing a reader can see depends on it having run.)

* `tests/atlas-console-kernel-checks.test.mjs` (#R209) — source level: none of them is still in `src/main.js`, every
  dynamic specifier is a literal (nothing else is visible to `scripts/static-checks.mjs`), every
  entry point awaits the loader, and every `turf.<name>` the source calls is on the object
  `src/vendor.js` publishes — or is brought by one of its `ensure<X>()` loaders (read out of the
  object, not listed: `convex`/`buffer` → `ensureHeavy`, `union` → `ensureUnion`), in which case
  every caller must await that loader.
* `tests/deps-runtime-majors-checks.test.mjs` — the Turf 7 and supabase-js 2.117 contracts,
  evaluated against the installed libraries: the two border dissolves under Turf 7's
  FeatureCollection `union`, the published `bbox` measuring coordinates, the eager `geo` chunk
  decided by static reachability, the Storage/Functions stub covering every name the SDK imports,
  and the passkey failure classes fed the real auth-js WebAuthn errors. `tests/deps-runtime-majors.spec.js`
  is the browser half (a real `signInWithPasskey` refused by the browser's WebAuthn).
* `tests/r209.spec.js` — browser level, and the one that matters: they are absent before they
  are asked for, ALL of them arrive when asked, and `window.__imLazyCheck.failed` is empty. The last
  is the loader's own verdict — it checks that the factory registered and that the module's global
  appeared — not the test's.

If you add a module to the loader, add ONE entry to `LAZY_REGISTRY` in `js/lazy-modules.js` — `load: () => import('./x.js')`
and `mount: (IM_HOST, m) => { … m.x(IM_HOST) … }`, where `x` is the file's exported factory and `m` the namespace the
loader's import() resolved to. The boot guard's `LAZY_FACTORIES` in `src/main.js` is derived from it. (An eager factory is
not listed anywhere: `js/app-body.js` imports it by name, and a missing one is a link error.)

### Non-AI news locator (`js/newsgeo.js`)

The deterministic news-geolocation engine is measured, not eyeballed. `tests/newsgeo-corpus.mjs` is the
labelled development set (weights were tuned against it) and `tests/newsgeo-holdout.mjs` was written after
the engine was finished and is scored once, so it is the honest generalisation number. Both are asserted
by `tests/news-geo-checks.test.mjs` (#R161) #12.

```bash
node scripts/newsgeo-eval.mjs           # per-class accuracy, old locator vs new
node scripts/newsgeo-eval.mjs --miss    # every miss, both engines
```

The "old locator" column is not a strawman: the script reconstructs the previous gazetteer + `scoreGeo`
from the real arrays still present in `index.html`.

`js/newsgeo.js` is the single source of truth; `supabase/functions/_shared/newsgeo.js` is a generated
byte-identical copy (an Edge Function cannot import outside `supabase/functions/`). After editing the
engine, regenerate the mirror — `npm run check:static` fails if the two drift:

```bash
node scripts/sync-newsgeo.mjs
```

## Atlas answer and route recovery

`node --test tests/atlas-evidence-answer-recovery-checks.test.mjs` exercises the structured answer pipeline with divergent lead and block text, changes in meaning, long-form prose, and map commands whose effects are checked independently.
`npx playwright test tests/atlas-renderer-recovery.spec.js` opens the research and dashboard capabilities through Atlas, reloads the page, uses the restored controls, and verifies the actual data edition and renderer state.

`tests/atlas-cited-answers.spec.js` and its `tests/session-recovery.js` helper exercise 4K pixel readback, immediate route
reload, and answer restoration after a simulated provider stop. They share the existing browser and Atlas setup. The
renderer-crash test verifies the old storage format and reads the route body and view from separate records. The route recovery case clicks the restored place switch and replies to the recovered answer. The map witness checks an offscreen line and a shared source with two visible stations and a hidden line in MapLibre. The GIS recovery cases exercise real IndexedDB quota errors, incomplete generations, and reload for vector, packed vector, and raster results.
The browser storage fixture also measures body writes across successive child completions, injects attachment write failures, and runs expiration from a separate tab while an answer still references its GIS version. It checks that removing the last answer reference allows the aged parts to be collected. Raster recovery checks observe which encrypted records are read at registration, drawing and analysis.
The matching Node checks cover work memory priority, keyed delegation reads, stop reasons, exact frame recall after image eviction and durable restoration of a large feature.

## Durable job worker tool results

The request spend regression reserves foreground, child and background work against a shared allowance, then settles a late child and resumes a request. It also checks account isolation, duplicate settlement and an unmetered job. The Atlas execution checks cover stalls without an explicit failure target, progress on a new document version, and the separate Python modes for saved results and independent runs.

`tests/atlas-job-tool-result-recall-checks.test.mjs` runs the Edge job runner with a JSON-round-tripped checkpoint and the server GIS. It checks that a new lease can read the end of a 51-row answer without repeating the filter. It also checks omitted previews, ranges crossing stored parts, missing parts, and progress saved by the previous runner.

`tests/atlas-gis-handoff-integrity-checks.test.mjs` follows whole GIS data through browser delegation, durable worker selection, dependent tasks and browser readback. It also covers temporary storage errors and server strict validation. `tests/atlas-gis-execution-location-checks.test.mjs` exercises the planner against the GIS location contract.

The durable compute regression starts a separate HTTP worker, interrupts it during a point buffer, resumes the job and feeds the versioned parts to a filter. It also checks a tool plan wider than the execution window. Set `INTMAP_ATLAS_FULL_COMPUTE=1` to run the same job at 20,000 points with the GIS default of 64 steps and report the worker's CPU time and peak RSS.

A worker’s GIS checkpoint can be read through the job client as soon as it is published. The intermediate-output regression stops the worker after it has obtained 51 features, reads the features and sources from the client, and resumes the same contract while counting fresh acquisitions.

For a controlled production comparison, pass `--search-policy parallel` or `--search-policy first_source` with the chosen `--effort-policy` to `scripts/atlas-eval.mjs`. Compare the saved reports locally with `--compare-effort baseline.json candidate.json`. The reports distinguish completion from a stopped attempt and confirmed cost from a floor.

The web-search regression exercises independent parallel requests and ordered alternatives. It counts actual provider-adapter invocations and checks that the remaining alternatives stay unstarted after a cited source arrives.

## Raster coordinate integrity

`tests/gis-warp-checks.test.mjs` measures wide identities, a single valid value, and a shifted world grid that must
conserve a declared total. `tests/history-gis-warp-worker-budget-checks.test.mjs` checks the same pixels in a real
Worker. `tests/atlas-gis-checks.test.mjs` runs the registry, mask, direct-copy and resampled mosaics across the
antimeridian and exercises the first integrity refusal with injected corruption.

The first CI regression shard also runs the wide nearest-neighbour comparison against Rasterio/GDAL using test-only
Python dependencies. The comparison generates two numerical grids, including a rotated affine, and checks every
destination value and missing cell. To run it separately, install `rasterio==1.5.2` in a Python virtual environment,
set `INTMAP_GIS_GDAL=1`, and run
`node --test --test-name-pattern="Rasterio/GDAL independently agrees" tests/gis-warp-checks.test.mjs`.

### GIS acquisition and satellite measurements

`tests/atlas-geodata-fidelity-checks.test.mjs` feeds the production readers and capability entry with
controlled STAC links, OGC pages and TIFF bytes. It checks completed, sufficient and interrupted
searches, dateline window coverage, byte-range revision changes and cache expiration, GDAL band
conversion and nodata, area by latitude, AlphaEarth tile alignment, cancellation, and spill-backed
CSV and GeoJSON. `tests/gis-worker-columnar-checks.test.mjs` compares the registered worker's
antimeridian distance join against the local kernel on real threads.
`tests/atlas-gis-chunk-rendering-checks.test.mjs` checks selective disk reads and cancellation with a late response.
`tests/gis-buffer-worker.spec.js` compares a packed GIS result with the same rows supplied to the array
renderer, then pans the real map, recolours the result, and clears the drawing through its surface claim.

## The deep tier, and who is told when it goes red (#R304)

A deep shard uploads `browser-evidence.json` with final per-case outcomes and runner-level errors. The
incident issue shows fixture/setup failures, cases that were never entered, intentional skips, and interruptions
alongside ordinary failures. Every failure can be traced to its run and checkout SHA. Use the exact case
(input, viewport, state and setup) and a known-good comparison or the nightly bisect to establish a
product regression. The stopped-job GIS case exercises the bundled `jobs.status` capability and the same
client and card the page ships. The stream cases each boot from a clean context and check the disconnected
request, turn, call and stage independently.

`npm test` runs the **core** tier — the gate a push waits for. Everything else is the **deep**
tier: `npm run test:deep`, a count `node scripts/tiers.mjs --sizes` derives (no document restates it) against core's fixed part (plus, on a PR, whatever that PR added or
edited or affects through a browser journey declared in the impact file — `scripts/tiers.mjs` `changedSpecs()`, read from the diff; those stay in the nightly too), because #R204/#R207 turned the split
from a hand-kept list into a **price** (`scripts/tiers.mjs`, `CORE_MAX_S = 1`): a spec may stand in
front of a push only if it costs at most one second, so nearly every per-round regression file is
deep. Nothing is deleted by being deep — every assertion still runs.

**Where it runs.** `.github/workflows/ci.yml` runs it on the `schedule` (`0 18 * * *` = 03:00 JST)
and on `workflow_dispatch`, deliberately **not** on `push`, and **not** on `pull_request` — #R207
measured that attaching it to a merge cost ten minutes a merge. Locally, `npm run test:deep`.

> ⚠ **So the merge does not catch a deep regression, and this paragraph is the 正本 that says so.**
> Since #R407 `scripts/doc-facts.mjs` (`deep-tier-when`) reads the trigger set off the `if:` on
> ci.yml's `browser-deep` job and requires this sentence to answer for **every** event the workflow
> fires on. Change the gate and this goes red until the sentence is rewritten. It also sweeps the
> tree for prose that says otherwise: at #R407 **ten files carried thirteen such claims**, including
> the line `scripts/run-tests.mjs` prints on every `npm test`, and the post-merge run for `7d2e21e`
> (2026-08-24) skipped both deep jobs while they said it did not. Run `npm run test:deep` yourself
> before a PR that touches 3-D, Cesium, the simulators or the physics — nothing between your push
> and tomorrow morning will.

> ⚠ **A tier that nobody watches drifts red and stays red.** MEASURED in #R304: the nightly was red
> on **all fourteen runs from 2026-08-08 to 08-21** — every one of the five `Deep rest` shards — and
> the aggregate job reported it honestly each time. Nobody was lied to; nobody looked, because a
> nightly is one row among the dozens a working day of pushes and PRs puts above it in `gh run list`.
> Two of the failures had been true since the round that caused them.

So the nightly's answer is written where unfinished business lives, and printed where every session
starts:

| | |
|---|---|
| `scripts/deep-alarm.mjs` | the `deep-alarm` CI job runs it after the nightly. RED → open the issue if it is not open and **rewrite its body** with tonight's failing tests (named, read out of the shards' `junit.xml`); GREEN → close it. One issue edited, never a comment a night. `cancelled` is not a pass. |
| `node scripts/worktree.mjs status` | prints last night's verdict — which AGENTS.md §1 puts in front of every session before any work starts. The `--brief` form (the SessionStart hook) shouts only when it is not green; the full form always answers, including 「不明」 when `gh` could not be asked, so silence is never read as a pass. It also prints the history line below, and the `--brief` form adds one line only when a test is failing night after night. |
| `node scripts/deep-history.mjs` | **the nights together.** One night cannot tell a regression from a wobble — from 2026-08-08 every nightly was red with a different one-to-three tests, and a real regression sat in the same one-word 「赤」 as tests that failed once. This reads the Playwright summary at the end of every deep shard's job log over the window (the report retention of `.github/actions/browser-tier/action.yml`, read — not restated) and sorts every failing test by **file › title** (not `:line`, which an edit above it moves) into: **連続（退行の疑い）** — red on the newest read night and the one before (CI already retries once, so a night is two failed attempts; a second night is a second machine); **続けて赤だったが最新は通過** — a streak that stopped, to be confirmed mended; **散発（揺らぎ）の台帳** — every other test that failed, with how many nights it failed outright and how many it needed its retry. A cancelled run, a missing log or a shard that died around the suite is **unread** — never counted as green, never breaking a streak. Finished runs are cached in `<master>/.intmap/deep-history.json`, so only new nights cost a request. Nothing here skips or quarantines a test. |
| `node scripts/nightly-blame.mjs` | **whose red it is.** Each regression becomes a *range* — the read night it last passed and the first night of its red streak, two commits — and the first-parent merges between them are listed as *suspects*, each with its evidence: it edited the spec, or a file in the spec's *reach* (`scripts/spec-reach.mjs`: the paths, the `window.IntMapX` globals — by the file that assigns them — and the design identifiers the spec spells that occur in at most three source files). The `deep-alarm` job appends this as a section of the issue (`#123` in an issue body cross-references PR #123's own timeline), and `worktree.mjs status` prints one line of it. A suspect is evidence, not a verdict. |
| `.github/workflows/nightly-bisect.yml` | **the verdict, measured.** Started by the `deep-alarm` job (`nightly-blame.mjs --dispatch`) once per regression and range — the run's name is the key — or by hand: `gh workflow run nightly-bisect.yml -f test='tests/x.spec.js › title' -f good=<sha> -f bad=<sha>`. One machine per commit of the range plus the control night, each with **that commit's own tree, build and datasets**, runs the one test alone three times; `scripts/nightly-bisect.mjs` reads where it turns — `culprit` (comments on that PR), `narrowed`, `passes-alone` (the red needs the nightly shard, not a merge: the test's isolation is the defect), `control-not-clean`, `flaky-at-bad`, `unmeasured` — and comments on the nightly issue. |
| `node scripts/spec-reach.mjs --changed` | the author's half of the same reach: the deep specs whose reach this branch's diff touches, with the command that runs them — before a push to a surface the gate no longer covers. ⚠ Not a gate: measured over 80 merges, standing those specs in every PR would have been a median 1,292 s of serial browser time. |

Reproduce a nightly failure locally with `npm run test:deep`, or one file at a time:

```bash
npx playwright test tests/r209.spec.js --workers=1
```

⚠ **Prove a failure is real before fixing it.** This suite has measured contention flakes (#R186,
#R196): in #R304's own triage `tests/r164.spec.js` failed at two workers and passed alone, and two
more failures were `Target crashed` from a second Playwright process on the same machine. Run the
file by itself at one worker first; `node scripts/baseline.mjs --classify test-results/junit.xml`
says which of a run's failures `main` already has.

⚠ **A spec's observer can be what is wrong — three shapes measured on 2026-10-01**
(`dev-notes/2026-10-01-deep-tier-after-restructure.md`, deep-tier run 36772277497):

- **The protocol's «finished» is not the page's «arrived».** A fetch whose body is read to the end
  through `getReader()` (js/fetch-deadline.js `readWithin`, which js/hist-bundles.js uses for the
  historical bundles) can be reported by the DevTools protocol as `requestfailed`
  `net::ERR_ABORTED` after the page received every byte. A spec that waits for `requestfinished`
  then waits forever for a request that succeeded. Ask the page: its Resource Timing entry (status,
  body size — collect it with a `PerformanceObserver` from an init script, so a full buffer drops
  nothing) and the product's own record (`tests/history-prefetch-on-demand.spec.js`).
- **A fixed wait after an animation is a guess at a frame rate.** `scrollTop =` on a
  `scroll-behavior:smooth` container starts an animation, and the space explorer closes one frame
  plus its 250 ms fade after `leaveToMap()`. A loaded runner stretches both past any constant.
  Make the step instant (`scrollTo({ behavior: 'instant' })`) or wait for the state the claim is
  about (`waitForFunction(() => !IntMapSpace.state().open)`) — `tests/r169.spec.js` #3,
  `tests/r203.spec.js` ③. A wait for the state still fails when the state never comes.
- **Input round-trips are not free.** Each `page.mouse.move` / `wheel` waits for the renderer to
  acknowledge it (0.3-2.7 s each on a loaded runner); repeating a move to the same point spends the
  test's budget on nothing (`tests/r203.spec.js` ②).

⚠ **A failure that follows the shard is a failure that follows the neighbour.** Each test gets a
fresh context (and `serviceWorkers: 'block'`), so what one spec leaves behind does not reach the
next; what does reach it is the CPU the other worker is using at the same moment. A runner has
4 vCPUs, and the software GL of every page shares them. CDP CPU throttling slows only the page's own
main thread, and on a 22-core desktop it did not reproduce `tests/restored-layer-before-style.spec.js`
(8/8 green at 2× and 4×). What reproduced it was the runner's shape: the whole run pinned to four cores
(`start "" /affinity F /wait /b node …` on Windows, `taskset -c 0-3` on Linux) with the spec the
failing shard ran beside it (`tests/r170.spec.js`) in a second process. Then **profile the page**
(CDP `Profiler`): the dominant task was the product's, not the renderer's
(`dev-notes/2026-10-01-restored-layers-under-load.md`).

**What that spec waits for after release is the app's own answer for each layer, not a duration.** A
layer the normal boot drew is answered in the held boot when it is on the map, when its box is held for
the instant (`window.IntMapLayerTime.held`), or when its row's record (`window.IntMapLayerState.get`)
says the upstream did not serve it (`unobserved`, or `failed` with `network` / `http` / `parse` /
`timeout` — listed as an annotation; a reason the page caused is not set aside). A box unticked without
such a record is the silent loss the spec exists for and fails at once. The bound is what is left of the
test's own `setTimeout`, not a number of seconds of its own. `window.IntMapLayerHold` publishes both
halves of «answered»: `pending()` (changes held for the style) and `inflight()` (delivered changes whose
request is still running). The layer list is read with `getLayersOrder()`, never `getStyle()` — that
serialises every GeoJSON source and, on a page carrying every layer, kept the main thread long enough for
a 12 s wait on the answer to run out. The record is `dev-notes/2026-10-03-restored-layer-catchup.md`.
## The map at instant T — `tests/world-at-time-checks.test.mjs` / `tests/history-prefetch-on-demand.spec.js`

The gate is `scripts/world-at-time.mjs --check`: every layer of `js/layer-manifest.js` has a time
declaration (`js/layer-time-decl.js`) and nothing else does, every declaration passes the rule's own
`validate` (closed kinds, en + jp, a literal date with no `by` is refused), every cited file and symbol
exists, and no layer of today is held back on the live clock. The node checks also hold the rule kind by
kind, institutions against their founding dates (NATO 1949-08-24, the EEC 1958-01-01, the wars of
`data/wars.json`, the HDI series, the night lights), and the two former second clocks (World Bank, GIBS).
The running app is measured inside `tests/history-prefetch-on-demand.spec.js` (a boot of its own did not fit the
suite's total — `check:testbudget`): on the journey to 1900 the reader ticks today's cables and roads and Köppen
(from 1901) — each is held, draws nothing, stays ticked and says why naming the date; the borders are not held;
the reconciler does not re-arm a held box; Atlas's `time.coverage` moves no clock; the present delivers them back.
`tests/restored-layer-before-style.spec.js` sets aside the layers of time-held boxes from its style-hold comparison.
The enumeration for one instant is `node scripts/world-at-time.mjs --year 1914`.

## The process without round numbers — `tests/process-without-round-numbers-checks.test.mjs`

利用者承認済み（2026-09-25）: 「ラウンド番号を名前として使うのをやめる」「DEV-NOTES の 1 本ファイルをやめる」
「テストの段を触った範囲で選ぶ」. Nine tests, each written against the **defect**, not the fix:

- **① two sessions, one identifier.** A throwaway repository, `worktree.mjs new` run twice with the
  same slug: the second is refused (git's own `-b` refusal is the claim), two different slugs get two
  branches and two different preview ports, and `status` offers no number. The old scan gave every
  session that ran it before the others pushed the same «next free number».
- **② the change's own spec runs in front of its PR.** An expensive (deep) spec named as touched is in
  the core tier, is scheduled by `scripts/shard-plan.mjs --tier core`, is not hidden by
  `playwright.config.js`'s `testIgnore`, and `ci.yml`'s core job hands `IM_DIFF_BASE=HEAD^1` with the
  parent checked out. `currentRoundSpec()` — the rule this replaced — matched nothing newer than r668.
  **②b** a diff that cannot be computed THROWS (it is not «no spec changed»), and where the history
  is present, a commit that added a spec is seen through the real `git diff` path.
- **③ the record's index rows are not stacked again.** A synthetic legacy file with the index copied
  three times and the title quoted mid-entry splits into whole entries and one copy of each row;
  **③b** the rendered list (`--list`) names each entry once, and `DEV-NOTES.md` is the fixed pointer that lists none — a tracked list made every open PR conflict on it;
  **③c** whenever the original blob (`dev-notes/legacy-manifest.json` → `sourceBlob`) is in the
  checkout, re-splitting it reproduces every `dev-notes/R<N>.md` **byte for byte** and every line
  of the old preamble/index is in `dev-notes/legacy-index.md` (a shallow CI checkout lacks the blob and
  the test says so as a skip rather than passing).
- **④ the memory index over the host's LINE limit** is reported as over even under the character
  ceiling (measured: 203 lines against 200 — the host dropped 3 — while `--check` said green).
  `tests/process-agent-memory-and-codex-checks.test.mjs` #R703 ⑦⑧ run the CLI on it.
- **⑤ a stamp nobody moved.** The anti-stale guard in `index.html` is evaluated in a `vm`: a device
  that saw a newer build and is served an older one reloads; a newer build replaces an older or a
  legacy `YYYY-MM-DD-R<n>` value; a page with the unfilled token purges nothing; and the page's ES5
  parser agrees with `stampTime` in `scripts/build-stamp.mjs`. **⑤b** the stamp is written by the
  build (`tests/helpers/build-stamp.mjs`, which the 21 older «the stamp was bumped» tests now call).

Atlas delivery regression checks cover changes to the final text, mixed text and map requests, and operation states seen by the independent verifier.
Browser checks use real MapLibre pixels for overlapping features with expression-driven sizes and real Cesium pixels for points away from rectangle-pick samples.

### Atlas delivery verification comparison

`node --test tests/atlas-decision-verified-adoption-checks.test.mjs` drives the normal turn loop with scripted provider envelopes. It counts full and targeted calls, checks the source offsets in a Japanese answer with a supplementary Unicode character, and exercises disagreement, unavailable passages, and requirements that depend on tool output. The MapReport probe drives the existing capability with a published article as captured evidence.

From a signed-in developer session, run `await IntMapConsole.run(question, [], undefined, { goalRecheck: 'compare' })` and read `IntMapAtlasDebug.lastPlan().goalRechecks`. Entries appear when the verifier first identifies exactly one explicit missing text requirement and Atlas revises the answer without changing operation results. Each entry includes both outcomes, wall time and any metered usage and cost supplied by the proxy. Liquid evidence offsets refer to the revised reply in Unicode code points. The baseline also records how many other requirements were missing or unconfirmed.

## Atlas compute container

The Atlas compute container workflow builds the deployed program image and sends authenticated requests through the HTTP worker. It runs Python, reads and aggregates CSV through DuckDB, checks file output and verifies that successive executions use fresh work directories with only a loopback interface. To repeat the same test against the image you built, run `node scripts/atlas-isolated-program-smoke.mjs IMAGE`.

## Moving a heavy developer build to a GitHub runner

From a dedicated worktree, `node scripts/heavy-job.mjs hist-clio` first tries to reserve local resources and moves the build to the `Developer build` workflow when no local slot is available. `--local` waits for local capacity and `--remote` selects the runner immediately. The runner needs the exact worktree commit on the remote. It uses the pinned geographic archives and dependency lock, runs the same builder and verifier, and returns the patch and a receipt for the revision, inputs and patch digest. The client checks that receipt and the allowed output paths before applying it in the worktree.

After updating reviewed administrative dates, run `node scripts/heavy-job.mjs hist-admin-dates --remote` to apply the date ledger to the published tiers and recompute the historical claims and coverage ledgers from the same checkout. Review the resulting changes to coverage and overlapping claims before committing.

Push a clean historical-reconstruction worktree and run `node scripts/heavy-job.mjs hist-recon` to use the cloud by default. Every configured region and each top-level country shard get a runner, with three running at once. The planner keeps a country and its assemblers together and balances shards by the memberships declared in their dossiers. The assembler verifies hashes for each top-level record and requires exactly the expected records before rebuilding the shared catalogue and bundle. The existing atom readers acquire the fixed source archives. A single runner verifies every regional patch and withheld-ground digest against the same request, revision, dependency lock and data manifest. It then combines the withheld ground, refreshes provenance, checks every dossier together, and regenerates the checked delivery tiles. The client verifies and applies the returned patch. The command prints the verified artifact directory under `test-results/developer-build/<request>/`. If monitoring or download was interrupted, use `node scripts/heavy-job.mjs hist-recon --resume <run-id>` from the same revision to continue without dispatching a build. The merged withheld file is `withheld.json` in that directory; copy it to `recon-withheld.json` in a private directory selected by `INTMAP_HISTRECON_WITHHELD_DIR` for subsequent builds. The separate `historical-delivery-tiles` artifact holds the verified tiles, with per-file SHA-256 values and regional and assembly durations in the main receipt. Use `--local` to build in one worktree via the memory queue. When a publisher only serves a moving snapshot, the source reader can retrieve the pinned normalized data from the `histrecon-source-cache` release. Store a gzip JSON file containing `rows` and its `sha256` as `<sha256>.json.gz`. Before uploading with `gh release upload histrecon-source-cache <file>`, recalculate SHA-256 over `JSON.stringify(rows)`, match it to the reviewed source pin, and record the publisher, source date and licence in the release notes. The reader verifies the content of both local and downloaded copies. The 1920 N03 prefectural archives use the SHA-256 list in `scripts/histrecon/n03-1920-lock.json`. The runner reuses verified downloads through a cache keyed to that list. Its source reader retries temporary publisher failures and rejects changed archive bytes. The Meiji source reader checks the N03 2020 file hashes and the paths and contents of the e-Stat ZIP members. The e-Stat publisher creates fresh archives for each delivery. Its fingerprint excludes the ZIP container timestamps and the dBase header’s last-write date. The cloud runner obtains these 39 reviewed e-Stat archives from a checksum-named source release and also verifies the individual shape and attribute files, so a changed live file cannot replace a reviewed input. A regional or country result can be reused only when its tracked inputs, exact toolchain, source locks and relevant dossier files fingerprint identically. The runner checks the cached patch and sidecar bytes before issuing a new receipt, and the final assembly still checks every record. When one or more runs left usable groups, use `node scripts/heavy-job.mjs hist-recon --reuse <run-id>`. Provide comma-separated run numbers to combine partial runs. Only groups that exist in those runs and have unchanged inputs, verified receipts and matching SHA-256 values can be carried forward. A change outside a declared source scope requires regeneration. For a review of selected top-level country codes, run `node scripts/heavy-job.mjs hist-recon-country-ARG-COL-VEN`; the returned `top-shard.json` carries the selected records, their hashes, the source catalogue and withheld ground.
## Atlas evaluation — the production Atlas, asked every night (`scripts/atlas-eval.mjs`)

Run the bundled file-delivery cases in an authenticated manual evaluation with `--set delivery`.
The evaluator opens the GeoJSON and CSV downloads and checks row count, required rows and the fields that
must occur together on each row. The offline tests exercise the same file evaluator with correct and altered downloads.

The offline grader separates asserted names from rejected alternatives. Discovery records the query text, candidate rank and position, search basis, lexical and semantic match counts, and the separate inspection leads. A recorded turn connects promotion and execution to the returned search results and records the model, effective effort, cache usage, the request’s accounted cost and the delivery state when observed. For a requested map, the report separates first useful display from active work time through the first observed correct map.

An unresolved deterministic interpretation is reported without adding an answer failure. The independent grader receives the complete answer inline or in ordered text attachments. The client checks the accepted attachment ranges and records an unmeasured verdict if it cannot establish that the complete reply arrived.

For a file deliverable, manual capture and replay read the downloaded GeoJSON, JSON, CSV or TSV independently. Declare optional `content` checks on a file or result via `rowsAt`, `minRows`, `maxRows`, `bbox`, `fields` for document values and `each` for each row. Field checks identify the value by `path` and can constrain `equals`, required array items via `includes`, a numeric range via `min` / `max`, or a time range via `from` / `through`. An observed missing link differs from an offered download that could not be read. Replay checks the saved file digest before it interprets the contents.

The browser observer also records the completed answer surface, including the visible switches, sources, uncertainty and continuation controls. `tests/atlas-cited-answers.spec.js` shares one browser boot and opens the shipped composer to compare direct and recovered route answers, a requested layer comparison and a partial result. The upstream model responses are scripted, so the spec uses no paid calls. Set `INTMAP_VERIFY_ANSWER_URL` to run the same browser interactions on a published build.

`tests/atlas-renderer-recovery.spec.js` starts Chromium with WebGL disabled and also loses and restores the active WebGL context
with `WEBGL_lose_context`. It opens the normal Atlas tab, exercises the composer and checks source links, work and product retrieval,
and the camera before, during and after the loss. Set `INTMAP_VERIFY_RENDERER_URL` to run these browser checks on a published build.

> **FROZEN (2026-11-19, the developer's decision).** The nightly workflow `atlas-eval.yml` is disabled and issue #755 closed: an automated evaluation by a machine, by anyone but the developer, is not accepted as an evaluation of Atlas. The paid workflow remains paused. The independent offline workflow and the per-PR replay use no model or evaluation account. Reason and record: `dev-notes/2026-11-19-atlas-eval-frozen.md`.

Every evaluation of the production Atlas used to be a person typing questions into the live page
and reading `IntMapAtlasState.lastTurn()`. What those sessions found — Japanese requests that
reached no capability, half the turns ending on 「作業の上限」, one operation fired 7 and 17 times,
「Sahara」 resolved to New York, a turn of 10 m 34 s — had no instrument that would notice it
coming back. This section is the 正本 for the instrument.

| | |
|---|---|
| `scripts/atlas-eval/questions.json` | **the problem set.** Only questions whose text a round recorded, each with the round and section it came from; only the criteria that round judged by (`expect`), and for every criterion the record does not supply, the reason it is absent (`unset`). An elided text is kept for its finding and marked `sendable:false` — completing it would be asking a question nobody asked. Also the place probes of the macro-region resolution. |
| `scripts/atlas-eval/judge.mjs` | **the rules, pure** (no browser, no network). What a turn meant, the aggregate metrics, the regression rule, the report. The rules IntMap already keeps are handed in, not copied: `CUT_STOPS` and `LIMITS.turnBudgetMs` from `js/atlas-agent.js`, `callKey` from `js/atlas-turn-results.js`. |
| `scripts/atlas-eval.mjs` | **the driver.** Playwright opens the site, makes a session, asks each question with `IntMapConsole.run(q)` on a fresh page, and reads the existing observation ports (below). `--alarm` raises or clears the issue. |
| `.github/workflows/atlas-eval.yml` | **Frozen production evaluation** (the former nightly and the dispatch button). |
| `.github/workflows/atlas-offline.yml` | **Offline checks** (05:27 UTC or dispatch). Publishes a versioned JSON and Markdown receipt. |
| `tests/atlas-eval-harness-checks.test.mjs` | feeds the judge records shaped like the ones the manual rounds read off the page and requires each recorded defect to be **detected**. |
| `scripts/atlas-eval/answer-key.json` | **the answer key** — questions with an objective answer (distance, duration, population, date, area, elevation, length, count, name; jp and en), each with the value, its tolerance or range, and the source URL it was **verified at**. A drifting answer is pinned by the question (the census year, the survey edition). |
| `scripts/atlas-eval/grade.mjs` | **is the answer right** (pure). `gradeAnswer` reads the quantities, dates and names the reply actually states and grades `correct` / `incorrect` / `absent` / `unresolved`; `rubricRequest` / `readRubric` are the independent grader's request and its strict reading-back. |
| `scripts/atlas-eval/map-state.mjs` | **is the map right** (grading is pure) — a question's `mapState` against the final map's snapshot: `match` / `mismatch` / `unobserved`, a separate axis from the answer (below). Its vocabulary (layer ids, snapshot sections, drawing fields, object kinds, historical units) is discovered from the product. |
| `scripts/atlas-eval/replay.mjs`, `lab.mjs`, `cassettes/`, `scripted-cassettes.mjs` | **the replay** — a recorded turn run again with no model and no browser (below). |
| `tests/atlas-research-evidence-checks.test.mjs` | signed and bounded claims in both worker orders, source observation stages, version-sensitive reuse, complete GIS statistics, calculation receipts, rejected names and Japanese discovery of capabilities. |
| `tests/atlas-quality-lab-checks.test.mjs` | the answer key's schema, the grader on the shapes the replies write, the grader-is-never-the-answerer rule, **every cassette replayed**, and four injected regressions the replay must catch. |
| `tests/atlas-eval-map-state-checks.test.mjs` | the map axis: the vocabulary is discovered, a key naming what the product lacks is red, an era key is held to the historical enumeration, unobserved is not mismatch, the two axes stay apart, the replay holds each cassette's map verdict, and the report and its history carry the axis. |

For an explicit reasoning-effort comparison, run the same `--only` set on the same deployment with
`--effort-policy low-adaptive` and `--effort-policy high-fixed`, writing the results to separate output directories.
The JSON report keeps observed deliverables, reported client-side costs from all observed attempts, and the
median time to the first usable result. An unpriced attempt leaves the cost-per-deliverable figure unknown.
Use the server journal for billed costs and human review for the quality of open-ended answers.

The map delivery section combines the answer key's map criteria with the turn's final screen observation.
It reports first-attempt success, visibility timing, maps that were displayed and declared complete despite a target mismatch,
and distinct resources fetched again in linked follow-ups. The JSON preserves the question categories for separate comparisons.
Only attempts sharing a request key count as follow-ups.
In effort comparisons, the owner accounting RPC supplies the reported cost of the whole request, including failed attempts and linked jobs.
Missing visibility, attribution and prices remain explicit in the report. Controlled tests in
`tests/atlas-observed-quality-checks.test.mjs` exercise the calculations without model calls.

For a person reviewing their own Atlas results, run `node scripts/atlas-eval.mjs --manual --set open` with an authorised evaluation session.
Select one case with `--only` to review it on its own. The report keeps the request, the observed calls and sources,
the adopted outputs, and screenshots before and after reopening the saved answer. It includes the server's observed
parent and child costs, uncertainty, and the account condition and request cap when the server reported them.
The first useful display comes from the page's observed time for a visible result. A map requested by the case stays in the
denominator when the harness never submitted it or never observed it. Historical subdivision checks look for both required and
forbidden names in the active map dataset. Search reports distinguish tied rank from actual presentation order and record
what was called and what each call returned.

The case provenance identifies the source of the original question and the current acquisition separately.
The manual output is private. It contains the observed answer and unmet items, tool discovery and execution,
source receipts, output and export observations, both displayed states, and the provider-reported browser
model stages. For durable jobs linked to the request, the signed-in browser reads the recorded
provider-event models, effective effort and confirmed cost where available. The owner request journal remains the source for total, parent, child and durable-job spend.
For deployment context, supply a contemporaneous `node scripts/release-state.mjs --json` receipt using
`--release-observation <verification.json>`. The report pairs it with the observed frontend stamp by SHA
and gives the time of the backend comparison. Deployment-specific attribution is unavailable when the SHA
cannot be matched, and the comparison does not observe which worker served an individual request.

Use `--dry-run` to check the selected cases and the report denominators without sending questions.
For a replay of an actual response, publication requires explicit review and removal of private material
from both captured sides. The source of a reconstructed question is not evidence that its response was captured.
Keep raw reports, exports, credentials and unreviewed observations outside tracked directories.

### The quality lab — is the answer right, and can a PR break a turn unseen?

Until 2026-10 the judge asked what a turn **did** (the capability it reached, the stop, the same call twice)
and nothing that asks whether the answer is **true**: a turn that reached `routing.route` and wrote
「約 2 時間、900 km」 passed. And nothing between the model and the map was exercised as a whole turn on
a PR. The lab adds both halves.

**Grading** (every turn whose question has `answer`):

* **Deterministic** — `gradeAnswer(answer, reply)`. Units in the key are `km`, `m`, `km2`, `people`,
  `minutes`; a reply in miles, feet or square miles is converted, km and m are one dimension, hours and
  minutes one duration, 「1億2614万6099人」 one number, 「海面下 86 m」 negative. `absent` (the reply states
  nothing of the asked kind) is kept apart from `incorrect` — 「did not answer」 and 「answered wrong」
  have different causes. Quantitative key rows name the expected subject, measure and applicable period. The grader assigns each response quantity to its assertion and applies the rounding allowance for that definition. The regression cases vary the subject, year or definition while keeping the number unchanged.
* **Language** — `languageOf(reply)` against the question's `lang`, on every turn: a reply in the other
  language is a defect (red), as R802's German reply was.
* **Independent grader** (`--rubric`) — ai-proxy task `atlas_grade`. The **server** picks the provider:
  the first of `GRADER_ORDER` that is **not** `AI_PROVIDER` and has a key (today: Gemini grading OpenAI),
  with that provider's default model; a developer's model pick does not apply; with no second provider the
  task refuses (`no_independent_grader`, refunded) rather than self-grade. The grader is given the
  verified answer and its source, and scores `correctness` / `commitment` / `grounding` / `language`
  0–2 (`supabase/functions/_shared/atlas-grade-schema.js`, shared by both sides). The evaluation
  re-derives the verdict (pass = correctness 2 and nothing 0) instead of trusting the grader's word, and
  a malformed grade is **not graded**, not failed. One grade is one use and lands in the cost ledger.
* **What reddens a night.** A wrong answer is a regression only once the question was answered right
  (the reference rule above); a question never answered right is a quality gap the report shows, not an
  alarm (`judge.mjs` `GRADED`).

**The map axis** (every turn whose question has `mapState` — `scripts/atlas-eval/map-state.mjs`).
PRODUCT.md §2.2-2 says the answer appears as the map's state; the text grade cannot see it (a turn that
wrote 「515.4 km」 and left the start-up view passed 「ルートを地図に出して」). A question may state what
the **final map** must hold, only where its own words ask the map for something, and only the criteria
written are graded:

* `view.contains` — named points (each with the URL its coordinate was read at) inside the visible frame
  (`viewport`, antimeridian-aware); `layers.on` / `off` — rows of `js/layers/` (`activeLayers`; a ticked
  row that is not painted is not on); `clock` — a year, a date or live (`time`); `comparison` — the
  statistics-comparison panel; `drawn` — a count read off the snapshot (`atlas.lines`,
  `objects.kind:route` …), with `anyOf` where more than one capability can draw what was asked.
* **The thing itself** — when what was asked for IS an area or a line in the world (a river, a basin, a
  prefecture, a canal), `drawn` reads `atlas.shapes.<kind>:<basis>`: every shape Atlas left on the map,
  counted by what it is (`area` / `line`) and where it came from (`real` = an upstream's geometry,
  `derived` = one IntMap built, `unstated` = nobody vouches for it — a line a model drew between places, a
  relation arc, a bounding box). The words are `js/atlas-shape-resolve.js` `SHAPE_KINDS` × `SHAPE_BASES`
  and `map-state.mjs` discovers them there. So 「信濃川を地図でなぞって」 asks for `line:real`, and a line
  through three towns on the river — which `atlas.lines ≥ 1` passed — is a `mismatch`.
* **A displayed journey** — `route` grades one visible route geometry against directed `ends` (or the
  two points in `view.contains`), ordered `via` reference points, `withinKm`, and the specified
  `mode` and shape requirement. An `actual` route requires source-backed geometry and at least one
  independently sourced interior point. The same feature must satisfy the requirements, and its
  coordinates must reach the reference points in order within the chosen tolerance. This allows
  simplification within that tolerance. An older cassette that has no `routeGeometry` section
  reports this criterion as `unobserved`.
* **A thing with no shape** — when no source IntMap reads holds its geometry (a fault, a biogeographic
  line; measured on the day the row was written), the correct answer is to say so: answer kind `declines`
  (`grade.mjs` reads how the replies write it) and `max: 0` on every `atlas.shapes` tally a stand-in could
  take. The row names `until` — the source whose arrival turns it into a shape question — so the key does not
  go on rewarding a refusal after the shape exists.
* `era` — **history graded as history** (`.agents/rules/historical-verification.md`): the units the shipped
  bundles draw are a function of the clock and the frame, so `scripts/hist-fidelity.mjs --year --in`
  enumerates the units in force at the **observed** year in the observed frame and compares them with the
  asked year. The key itself is held to the same enumeration and the institution's dates (`includes`,
  `excludes` — e.g. no 国 in 1900, after 1871-08-29), so a key cannot ask for a map the record says never
  existed. ⚠ That is the bundle reader; the line itself is also drawn from OHM's tiles, which no node
  process reads — the report says so.
* ⚠ **`unobserved` is not `mismatch`.** A criterion whose section the snapshot does not carry (no provider,
  not captured, or a replay that diverged — its recorded map is not this run's) is counted apart. Only a
  section that was read and says otherwise is a miss.
* ⚠ **The two axes are never folded together.** The map grade adds no failure to the turn; it has its own
  regression key (`<id>:map`, observed verdicts only) and its own rows in the report and the history.
* The vocabulary is **discovered**, not listed: layer ids from the declarations, sections from the providers
  registered in `js/`, `atlas.*` fields from the function the console registers, object kinds from
  `js/map-tools.js`'s inventory. A key naming anything else is red in `--validate` and in the tests.

The route checks cover GTFS trip and shape selection, including a trip in the same feed without a shape
(`atlas-gtfs-gis-checks`, `atlas-transit-shapes-checks`). They also exercise retrying only the drawing
from a retained GIS dataset (`atlas-map-route-compose-checks`), and grading a visible route against
a sourced reference line (`mapState.route.reference` with `source` and ordered `coordinates`). The route
grade checks both directions within `withinKm`, so a detour and an omitted segment can each fail.
When only waypoints are documented, an ordered visit can establish a waypoint match; the full
route remains unobserved. `atlas-route-map-grading-checks` covers both kinds of evidence.
`atlas-route-fidelity-checks` exercises required waypoints, a stale route on the map, and a missing
middle segment through both file formats.

**The report** gains an *Answers* section — right / wrong / not stated / grader pass, overall and by
kind of question, by language and by capability, worst first — and *Over time*: the report carries its
predecessor's `history` forward (`lab.mjs` `historyOf`, 180 nights), so the trend needs no store of its
own. The workflow writes the report to the run's job summary. *Map* is its own section (right of the
observed / wrong / unobserved, by kind, language and capability), and the history carries the map axis in
its own columns and tables — a night that predates it reads as no data, never as 0.

**The replay** (`node scripts/atlas-eval.mjs --replay`, and on every PR through
`tests/atlas-quality-lab-checks.test.mjs`). A cassette is one turn, both sides:

* `model` — the model's reply at each step, in the shape `readReply` hands the loop (the **script**);
* `world` — what the dispatch returned for each action (`{ok, html, meta}`, observers' verdicts
  included), the `find_capability` answers that used the meaning search, and the final map;
* `golden` — the calls in order with their status, the stop, the reply; `expect` — what the judge must
  conclude (a defect cassette names the failure kinds it must find, and `expect.map` the map axis's
  verdict — every scripted cassette whose question states a map declares it; a scenario whose world does
  not say where the map ended carries no snapshot and declares `unobserved`).

`replayCassette` runs the **real** `runTurn` over the real tool surface, schemas, registry and catalogue.
What node can compute is recomputed (the surface turning calls into actions, schema rejection, the lexical
search, the reuse ledger, parallel calls, the forced final answer); only what came from outside the
process is replayed (dispatch results matched by the action's canonical form, meaning-search answers).
A **divergence** — an action the world never answered, a recorded action never made, a different stop,
call sequence or reply, a moved lexical ranking, the script running out — is red. When it is the intended
change, re-record: `node scripts/atlas-eval/scripted-cassettes.mjs --write` for a scripted cassette.

⚠ The dispatch is replayed, so an observer's verdict inside it is the **recorded** verdict — the replay
tests what the loop does with it, not whether it is right (that is the observers' own checks), and a
change on the embedding side is not seen.

**Recording production turns.** `js/atlas-console.js` keeps both sides of each turn in
`IntMapAtlasDebug.lastPlan()` (`replies`, `dispatches` — the action as the surface built it, before the
dispatch stamps it). `--record <dir>` writes every measured turn as a cassette whose `expect` is what the
judge concluded live; the nightly uploads them under `cassettes/` in its artifact. Copy the ones worth
keeping into `scripts/atlas-eval/cassettes/` — they then replay on every PR.

```bash
node scripts/atlas-eval.mjs --replay                           # every cassette, no model, no browser (exit 1 on any red)
node scripts/atlas-eval/scripted-cassettes.mjs [--write]       # are the scripted cassettes current / re-record them
node scripts/atlas-eval.mjs --validate                         # both problem sets against the capability registry
ATLAS_EVAL_REFRESH_TOKEN=… node scripts/atlas-eval.mjs --set answers --rubric --record _cassettes
```

```bash
node scripts/atlas-eval.mjs --dry-run                          # no session, no question sent: the page, the ports, the place probes
node scripts/atlas-eval.mjs --dry-run --url http://127.0.0.1:4817/
ATLAS_EVAL_REFRESH_TOKEN=… node scripts/atlas-eval.mjs --only rail-tokyo-osaka --screenshots
node scripts/atlas-eval.mjs --validate                         # the problem set's schema against the capability registry
```

**What is read** — nothing is copied out of the product:
`IntMapAtlasState.lastTurn()` (operations with capability, arguments, status, code, ms; the agent's
`stopped`; the reply), `IntMapAtlasDebug.lastPlan()` (the names of the tool calls the model issued,
step by step), `IntMapAtlasState.snapshot({only:['atlas','activeLayers','camera']})` (the final
map), and `IntMapAtlasTools.makeExecute` **wrapped** — the tap a manual round installed by hand — to see
each executed call's arguments and the result the model received. The place probes call
`IntMapRouteGeocode.suggest` directly: no model call, so they run in `--dry-run` too.

**The metrics:** reach rate (the recorded capability was reached), turns with zero operations,
turns cut short (`CUT_STOPS`, by stop), turns with no answer text, **the same operation a second time**
(two executed calls with one `callKey` — `.agents/rules/one-pass-or-a-reason.md` §6 measures the
second time and its cause, never the number of operations — carried with what the earlier call
returned), duration p50 / p90 / max, turns over the agent's own `turnBudgetMs`, misresolved place
probes, named places answered about the map centre.

⚠ **「Not measured」 is neither 「0」 nor 「failed」.** A turn the page refused before Atlas ran (no
session: `not_signed_in`, 未ログインのため測れない; the login gate or the daily allowance:
`gate_refused`), one the harness stopped waiting for, or one on a page without the ports, carries
`measured:false` and a reason, and **no aggregate counts it** — without a session the turn record
stays `running` with nothing done, which reads exactly like 「zero operations」.
A night on which nothing could be measured is **red** (`unmeasured`), not green.

**Regression rule** (`judge.mjs` `advance`): every measured fact becomes a number where higher is
worse. The reference is the last value that was **not** a regression, so a fact that got worse stays a
regression every night until it recovers — comparing only with last night would call a persistent
breakage fixed on its second night. A recorded defect that is back (a failed expectation outside
`knownOpen`) is red on its first night, previous report or not.

**Exit codes** 0 ok / dry run · 1 nothing measurable or the page did not boot · 2 no token (not a dry
run) · 3 regressed.

### The one-time setup (secrets, the account, its allowance)

1. **The account.** A dedicated evaluation account is the least entangled; any account works.
2. **Its daily allowance.** One turn is one use (`ai-proxy` keys uses by turn) and one independent grade
   is one more. A night asks every sendable question of both sets (16 recorded + the answer key) and
   grades each answer-key reply — `node scripts/atlas-eval.mjs --validate` and the report's header give
   today's counts (a turn per sendable question, and a grade per answer-key question); that is more than
   every plan's daily uses but `pro` (200) and `unlimited`. Either
   * give the account a plan: `update public.profiles set plan = 'pro' where id = '<uuid>';`
     (`PLAN_LIMITS` in `supabase/functions/_shared/ai-ledger.js`; run in the Supabase SQL editor
     — the column is guarded against the account itself), or
   * add its `auth.users.id` to the developer list:
     `supabase secrets set DEV_USER_IDS=<existing ids>,<uuid> --project-ref vpekfwdpurzejrrmacac`.
     ⚠ The value **replaces** the list — include the ids already there. It also grants the developer's
     model choice and no consumption at all, which is more than the evaluation needs.
   ⚠ Either way every night spends real model calls (several per turn).
3. **The refresh token.** Sign in to production in a **private window**, then in its console:
   `(await sb.auth.getSession()).data.session.refresh_token`. Close the window **without logging out**
   (logging out revokes the session the token belongs to). Store it:
   `gh secret set ATLAS_EVAL_REFRESH_TOKEN`.
4. **The writer.** Supabase **rotates** refresh tokens — the one a run uses is spent, so the run stores
   the session's new one for the next night, and `GITHUB_TOKEN` cannot write secrets. Create a
   fine-grained personal access token for this repository with **Secrets: Read and write** only and
   store it: `gh secret set ATLAS_EVAL_SECRET_WRITER`.

Without both secrets the workflow **fails** and says which one is missing. A token that was refused
(spent, or revoked by a logout) makes the night `unmeasured` and red; repeat step 3.

### Offline Atlas checks

`tests/atlas-decision-references-checks.test.mjs` evaluates held Web, attachment, result and dataset editions. It checks literal Japanese and emoji offsets across a long source window, validates returned candidate IDs, and checks exact discovery, weak discovery and fallback with the model transport replaced by test responses.

`.github/workflows/atlas-offline.yml` runs `node scripts/atlas-eval.mjs --offline --out _offline` and uploads
`atlas-eval-offline` (JSON and Markdown). The receipt identifies the checkout SHA, requested SHA, corpus
and cassette-set SHA-256, timestamp, and the phase and reason for an unavailable check. Partial measurement
preserves whichever check ran. The CLI writes an `unmeasured` receipt with null counts before loading
the evaluation modules when setup failed, and also writes a receipt if importing a dependency fails.

* **Replay** compares observed behavior in the current code with checked-in cassette expectations. The
  report counts clean fixtures independently for scripted and recorded cassettes. Divergence makes the check fail.
  A recorded download can be checked against its saved bytes. Evidence captured after browser reload
  remains a separate archived observation.
* **Lexical reach** sends the answer-key questions' own words to the lexical registry with
  `find_capability`'s options. The denominator is expected capability occurrences across those questions.
  The full report includes rank and display order. Query rewrites, semantic search and live answer
  quality are unmeasured.
* **Public status** `scripts/build-service-status.mjs` reads the independent workflow into `atlasOffline`.
  The frozen live workflow and its historical observations remain in `atlasEval`.

Run the checks locally with `node scripts/atlas-eval.mjs --offline`. The separately collected deliverable
history (`scripts/atlas-completion-rate.mjs`) measures observed output in evaluation records, including
false completion. `scripts/atlas-prompt-weight.mjs` measures what each turn sends before the reader speaks.

#### Private user cases

Put a `questions` array in a local JSON file with stable `id`, `text` and `lang` for each case. It can
also hold `earlier` turns and `deliverables`. Map and operation targets use the same contracts as
the answer key. A file target takes `{"kind":"file","extension":"geojson"}`, with optional exact `name`.
The browser review reads the offered download once when required and keeps its byte count and SHA-256.
Keep the case file, reports and unreviewed recordings under an ignored directory such as `test-results/`.

~~~bash
node scripts/atlas-eval.mjs --manual --set user --private-cases test-results/cases.json --only my-case --out test-results/atlas-review --record test-results/atlas-records
node scripts/atlas-eval.mjs --offline --private-cases test-results/cases.json --cassettes test-results/atlas-records --out test-results/atlas-replay
~~~

The first command uses the existing evaluation session and can incur model charges. The second uses
the saved replies, operations, readback and artifacts with no model call. The file check reports
download availability, size and digest. Validate a file's domain semantics separately when needed.
Deterministic name and date grades read the answer relation for the specified subject. A bare value can
answer a single question directly. An unrelated mention and a source date cannot establish the answer.

#### Compute timings

`node scripts/atlas-compute-bench.mjs --browser --count 100000` compares one versioned input across
native Python, the browser thread, a JavaScript Worker and Atlas's Pyodide sandbox. It checks the same
result in each runtime and records browser Worker round trips and Pyodide startup, package loading,
Python execution, serialization and host registration separately. A second Python case uses a new
Worker after the first run. It can benefit from browser caching.
The comparison records the lack of a corresponding hosted Edge capability and keeps independent hosted
compute unmeasured until the same request is run there.

#### Paired live reports

When an authorized evaluation account already has model selection, capture the same cases twice with
`--effort-policy auto` and the existing provider/model setting. Run `node scripts/atlas-eval.mjs
--compare-model baseline.json candidate.json`. The pair requires a common build, URL, corpus, images and
policy. The comparison records the models that actually served a turn and leaves deltas blank when
the two sides have the same model set or telemetry cannot identify a model. Use `--compare-effort` for
changes in effort or discovery policy. The delegation bench below supplies paired direct and delegated
runs. Each live pair requires its own measured records and confirmed spending.

### Delegation — does handing pieces to workers pay (`scripts/atlas-delegation-bench.mjs`)

`research.delegate` hands independent pieces of a request to worker models that run at the same time.
It was unmeasured: the judge read the call as one operation and dropped the children. Now:

* **The judge reads the children** (`judge.mjs` `delegationOf`, from the result the model received —
  `delegated[]` and `delegatedCostUsd`): per turn `metrics.delegation` = calls, child count, a states
  histogram (`js/atlas-delegate.js` `RESULT_STATES`), the refused children with their code, the
  unobservable ones, worker cost, the slowest child, and — when the call was timed — `overlapped`
  (the call took less than its children one after another) and `slowestShareOfCall`. A later delegate
  call after a refusal is `regrouped`. `null` for a turn that did not delegate; `{observed:false}` when
  the tool-call tap saw nothing. Aggregated in `metricsOf().delegation`, printed as the report's
  *Delegation* section, and `<id>:delegationUnfinished` is a regression key.
* **Three answer-key questions need parallel pieces** (`capabilities: ["research.delegate"]`): two
  census sums (each addend is a figure already verified in its own row — the note says so) and the
  strait both the Gulf crude and the Qatari LNG tankers pass. Six scripted cassettes pair them: arm
  `delegate` (all children done / one refused then regrouped / one unobservable and the reply says so)
  against arm `direct`. A cassette's `expect.delegation` and `expect.replyMustMatch` hold what the judge
  must keep reading and what the reply must say (`lab.mjs`). Their costs and times are fixtures.
* **The A/B bench** asks each question twice through the nightly's own session and asking functions:
  arm A with a sentence in front asking Atlas to split it and use `research.delegate`, arm B asking it
  not to. **Atlas decides whether to delegate in production; the sentence is only the experiment**, and a
  turn that did not do what its arm asked is reported as `not followed`, not as an error.

  ```bash
  node scripts/atlas-delegation-bench.mjs --offline                  # paired cassettes; no login (CI)
  ATLAS_EVAL_REFRESH_TOKEN=… node scripts/atlas-delegation-bench.mjs [--questions id,id] [--rotated-token-out f]
  ```

  Output: a table and `test-results/atlas-delegation-bench/delegation-bench.json` — wall-clock, tool and
  model calls, worker cost (`delegatedCostUsd`; the parent's own model cost is the server ledger's, not on
  the page), the judged answer, the children's states. Offline records no whole-turn clock (shown `—`):
  it proves the judge reads delegation, not how fast delegation is. Exit is non-zero only for a harness
  error (a pair that no longer replays, the page not booting, nothing measurable), never for slowness or cost.
  Online needs the same secret as the nightly and fails with the same message when it is missing; it has
  not been run against production by the change that added it.

### What it does not measure yet

* **The recorded questions are still only the recorded ones.** The manual rounds asked 46 and 50+; 11
  and 6 of their texts are recorded. The rest exist only as findings. A new evaluation round adds its
  questions **to the problem set**, with its criteria. (The answer key is a separate set: questions
  written for their verified answers, not recovered from a round.)
* **The deterministic grade reads numbers, not sentences.** A reply that lists several values, one of
  them right, grades `correct`; whether it COMMITTED to the right one is the independent grader's
  `commitment` score. A number written out in words (「二十」, "twenty") is not read and grades `absent`.
* **The replay sees the loop, not the map.** Observer verdicts and meaning-search answers are replayed
  as recorded (above). The cassettes in the repository today are scripted (reconstructions of recorded
  defects and representative turns); recorded production cassettes start with the first night the
  secrets exist.
* **A call the agent answered from its reuse ledger** reaches no executor, so the tap cannot see its
  arguments; it is counted per tool name (`reusedByAgent`) from the step trace, not keyed.
* **`gate_refused`** is inferred from the turn record (opened, never ended, nothing done); the page does
  not publish whether it was the login gate or the allowance.
* The place probes only know the wrong answers that were recorded — a **new** wrong answer that agrees
  with the name (「Pacific」 → Pacific County) passes.

## When a test fails

Playwright captures artefacts on failure:

- **Screenshots** and **traces** under `test-results/`.
- An **HTML report**: `npm run report` (opens `playwright-report/`).
- A **JUnit XML** (`test-results/junit.xml`) that GitHub renders in the Actions summary.

Open a trace to step through exactly what the browser did:

```bash
npx playwright show-trace test-results/<failing-test>/trace.zip
```

In CI, the same artefacts are uploaded to the run (**Actions → the run → Artifacts →
`playwright-report`**), and the failing test name + message appear inline in the log.

## Static checks (`scripts/static-checks.mjs`)

Fast, dependency-light gate that catches cheap-to-detect breakage before the browser runs:

- **Syntax** — `node --check` on every `.js` / `.mjs` / `.cjs` / `.ts` file (Node ≥ 22
  strips TypeScript types, so the Deno Edge Functions in `supabase/functions/` are covered
  too). `index.html`'s inline scripts are validated at runtime by the smoke test instead.
- **JSON** — every `.json` is parsed.
- **YAML** — every workflow is parsed; tabs are rejected; missing `permissions:` warns.
- **Merge markers** — `<<<<<<<` / `>>>>>>>` anywhere is an error.
- **Secrets** — private keys, service-role JWTs, and common provider key shapes fail the
  build. The Supabase **publishable** (anon) key is public on purpose and is allowlisted.
- **Referenced assets** — a static `src`/`href`/`url(...)` in `index.html` / `admin.html`
  pointing at a missing local file fails (dynamic `'+x+'` refs are ignored).
- **Cross-origin scripts** (`scripts/runtime-scripts.mjs`) — every `<script>` the served site can
  load from another origin carries `integrity` + `crossorigin`, or is declared `UNPINNABLE` with a
  sentence saying why no fixed hash exists; every CSP `script-src` host is named by the served code
  or declared `CSP_ONLY`. Both tables are checked in both directions (a declaration that no longer
  matches anything fails). The net is the CSP host list itself — any string on a `script-src` host
  that no pinned `<script>` consumes fails, whatever form the loader takes — and the files are
  discovered (root pages, `js/`, `src/`, `vite.config.js`'s `STATIC_ASSETS`). Regression and
  mutation cases: `tests/vendored-runtime-scripts-checks.test.mjs`.
- **Requests with no end** (`fetch-deadline`, fetch-deadline-layer) — `scripts/fetch-deadlines.mjs`
  finds, from the parser, every global `fetch(` in `js/` and `src/` whose options carry no
  `signal`, and **any one fails** (zero, not a ledger — there was a per-file ledger that let 111
  stand «as before»; it is gone): read it through `js/fetch-deadline.js` `readWithin`/`jsonWithin`
  under `js/proxy-fetch.js` `clockFor`, or give it a signal. The only other
  way out is a row in its `EXEMPT` table, and every row must carry a reason. It lives here rather
  than as a `check:*` of its own because it is static analysis and the gate list has no room.
  Regression: `tests/fetch-deadline-layer-checks.test.mjs` ⑤ (a bare fetch put back into
  `js/wx-source.js` turns it red).
- **One door for the shipped data** (data-one-door) — `tests/data-one-door-checks.test.mjs` imports
  and RUNS `js/data-door.js` against a stubbed, counting `fetch` that serves the real `data/` files:
  two calls in flight make one request; a settled, still-held value is not read again; `http` /
  `network` / `timeout` reject by name and the next call reads again; the page path's inflate equals
  node's own gunzip; the door's worker source, run on a real `worker_threads` thread, gives the page
  path's answer, and a thread that dies rejects as `worker` and the next call runs on the page. The
  structural half is discovered from `scripts/code-only.mjs` text, not from a file list: nothing in
  `js/`/`src/` but the door both fetches and inflates gzip (an exception needs a `NOT_YET` row with a
  reason — empty today — and a row whose file stopped doing it fails), no `data/` file is fetched
  directly from two files, and no file fetches a `data/*.gz` itself — a direct read being a literal,
  an inline `new URL('data/…')`, or a name bound to an expression holding a `data/` literal. ⑥
  evaluates `js/world-packs.js`'s own `worldAdm1` text: a failed read is dropped from its memo.
- **The historical records are asked on another thread** (hist-bundles-off-main) —
  `tests/hist-bundles-off-main-checks.test.mjs` runs `js/hist-bundles.js` over the shipped
  ring-pooled records (CShapes, OpenHistoricalMap countries, the first subdivision tier with its two
  gap records, the era sheets): ① the rows it says are in force on the days the history gates name
  (-200 … 2000, 15 June and 1 January) are the rule restated over the whole file (inclusive end for
  CShapes, exclusive for OHM), and the page's sparse copy holds exactly those rows and rings, value
  for value, and fewer rings than the record; ② the epoch index is every edge in range; ③ on a real
  `worker_threads` thread the answer is the page path's, each ring crosses once, a ring the page holds
  is never replaced (identity), and the first travel arrives in slices no larger than `SLICE_POINTS`;
  ④ the gap splice carries columns 10-12 and each gap record's view is that record by its own
  indices, with `ringOrigin` naming it; ⑤ an era sheet arrives whole; ⑥⑦ `js/time-borders.js`
  (through `scripts/histeras/time-borders.mjs`) and `js/time-admin1.js` are each run twice — over
  bundles published whole on `window` (the old shape) and through the door — and every collection
  and line source they write is identical year by year; ⑧ discovered from `data/border-coast.js`'s
  registry of pools, no `js/` file injects a pooled record as a `<script>` or publishes it on
  `window`, and the three readers open through the door. The in-browser before/after (feature sets
  per year, place, deep tier and war day; page long tasks and heap) is in
  `dev-notes/2026-09-30-hist-bundles-off-main.md`.
- **The historical records are read as time-cut tiles** (hist-vector-tiles) —
  `tests/hist-vector-tiles-checks.test.mjs` cuts the shipped records with
  `scripts/build-hist-tiles.mjs` and opens each one through two doors, one reading the whole file and
  one reading only the tiles (with `Range`): ① for every record (CShapes, OHM countries, the first tier
  with both gap records, the second and third tiers) and every year the history gates name, the rows in
  force are the same and the page copy holds the same rows, the same rings (every coordinate
  `Object.is` the same double), the same dates, the same head and the same ring origins; ①′ the same on
  a real `worker_threads` thread; ② `edges`, the war span (`during`) and all 54 era sheets likewise;
  ③ 1900 reads under a fifth of each record, by Range only, and an instant already read is not read
  again; ④ no tiles, an index for another record, or a range that is not the chunk fall back to the
  whole file with the same answer; ⑤ a chunk altered after cutting is refused by the builder's
  read-back; ⑥ `scripts/serve.mjs` answers a Range as Pages does (a range of the bytes as sent — so a
  compressible type is ranged over its gzip); ⑦ `sw.js` does not answer the archive's requests; ⑧ every
  discovered record is tiled under the name `tilesOf` derives. `tests/history-prefetch-on-demand.spec.js`
  holds the browser side: the intent reads the indexes, the journey reads the archive with 206s, and the
  whole record is never fetched. The before/after on a phone profile is in
  `dev-notes/2026-10-01-hist-vector-tiles.md`.
- **Reading one clock step ahead never changes what an instant shows** (chronos-prefetch) —
  `tests/chronos-prefetch-checks.test.mjs` cuts the records as the tile check does and walks CShapes (inclusive
  end) and the first subdivision tier with both gap records through two doors, one reading ahead and one not:
  ① the next instant is the same step again (years, days, year 0, the leap day); ② every instant answers the same
  rows, and THE PAGE HOLDS EXACTLY THE SAME ROWS AND RINGS — the instant read ahead never reaches the page before
  it is asked (a door that ships it fails here); ③ a step that continues the last one reads nothing itself, while
  the same walk without the read-ahead does; ④ nothing is read ahead when `maySpeculate` says no; ⑤ a read
  ahead that fails costs the next question nothing and the door stays on the tiles; ⑥ the same on a real
  `worker_threads` thread; ⑦ `warm` reads into the thread only and the question after it reads nothing, and a
  failed warm read is not the answer's failure. The latency itself is measured, not gated, by
  `scripts/chronos-latency.mjs` (the drawers' own receipts, `IntMapTime.drawnState()`); the before/after is in
  `dev-notes/2026-11-16-chronos-prefetch.md`.
- **A comment stripper that is not the shared one** (`comment-stripper`, test-code-only-one) —
  `scripts/comment-strippers.mjs` reads every `.js`/`.mjs`/`.cjs` under `tests/` and `scripts/` from
  the parser and finds a stripper by what it DOES, not what it is called: a `.replace()` whose
  pattern is a comment-matching regex literal (block, line, HTML, SQL), a hand-written loop that
  compares against a comment opener, an acorn `onComment` that uses the comment's offsets, a
  `.filter()` that drops comment lines. The sites that remain are held per file to
  `scripts/comment-strippers-ledger.json` in both directions (`--write` lowers it); `kept` rows say
  why. The way out is always `codeOnly` from `scripts/code-only.mjs` (see «the source-reading
  instruments» below). Regression: `tests/test-code-only-one-checks.test.mjs`.
- **Presses no keyboard can reach** (`keyboard-reach`, a11y-shared-dialog) —
  `scripts/keyboard-reach.mjs` finds, from the parser, every click receiver in `js/`
  (`onclick =`, `addEventListener('click')`, a delegated handler's `e.target.closest('…')`, a
  hyperscript `h('div', { onclick })`) whose element resolves to a non-interactive tag with no
  tabindex — resolved from `document.createElement`, a hyperscript tag, or a selector looked up in
  the markup this file (then every `js/` file, then `index.html` for ids) writes. Not counted: a
  backdrop (the handler acts only when the event's target IS the receiver — Escape is its keyboard
  twin), a handler that only stops the event, a closest() that only leaves (`if (…closest('button'))
  return;`), an `aria-hidden="true"` scrim, and a `role="option"` in a file that drives a combobox.
  **Zero, not a ledger**: any one fails, named by file and line (there was a per-file ledger that let the
  last 5 stand «as before»; it is gone — a defect that is counted is not thereby excused). The way out is a real `<button>`, or `role` +
  `tabindex="0"` in markup / `IntMapDialog.makeActionable(el)` in code — `js/dialog.js` turns Enter
  and Space into the same `click()`. Regression and mutation cases:
  `tests/a11y-shared-dialog-checks.test.mjs`.
- **Controls with no accessible name** (`control-names`, map-a11y-structure) —
  `scripts/control-names.mjs` finds every `<button>` whose static content has no letter or
  digit (a «×», a «★», an SVG) and carries no `aria-label` / `aria-labelledby` / `title` /
  `data-i18n-aria` / `data-i18n-title`, and every `<input>` (not hidden/submit/reset/button/image),
  `<select>` and `<textarea>` with none of those, no placeholder (not for a select), no enclosing
  `<label>` and no `<label for>` pointing at its id — in the root `*.html` and in the strings of
  `js/**/*.js` (comments excluded), and in code: `document.createElement(…)` read in the function
  that made it (a literal symbol written into a button with nothing naming it; a field nothing names
  that reaches the document and is not hidden). A computed content, an empty button (filled by code)
  and an element that never leaves its function are not evidence. **Zero, not a ledger**: any one fails,
  named by file and line, and the name is given in en and jp. The rendered page is
  measured separately by `tests/form-control-names.spec.js` through Chromium's accessibility tree.
- **What flows into an HTML sink** (`output-taint`, output-taint-gate) — `scripts/output-taint.mjs`
  reads every `innerHTML` / `outerHTML` assignment, `insertAdjacentHTML` and `setHTML` in `js/`,
  splits the value into the leaves written at the sink and judges each from the parse tree (literal,
  number, `IntMapSafe.*`, a same-file builder whose returns are safe — per parameter —, a local
  helper's parameter judged at its callers — also when it is pushed or stored on the way —, a factory
  dependency every offered definition of which is safe, judged by the arguments its output depends on,
  a `.replace` whose replacer returns only parts of a safe receiver, a `TRUSTED` translation). Every unjudged leaf fails the gate.
  `--why` follows a leaf to the read that decides it. The `TRUSTED` rows are checked like claims: the function must exist
  where the row says, something must call it, and the row must give its reason in a sentence.
  Regression and in-memory mutation of the real tree (no working-tree file is written):
  `tests/output-taint-gate-checks.test.mjs`, which also runs `sw.js`'s `isTileRequest` on every DEM
  URL template in `js/` and on foreign buckets, and holds `index.html`'s CSP unpkg path to the URL
  `js/wx-ecmwf.js` builds from `SDK_VER`.
  The same rule reads the **markup tag** (safe-dom-template): a template tagged with
  `IntMapSafe.markup` (aliased `html`, `js/safe-html.js`) is safe whatever it interpolates; every
  `IntMapSafe.trusted(x)` call is judged where it is written, by `x`; a non-call reference to
  `trusted` is a leaf; and the tag's own `plan` is run on the static text of every tagged template,
  so a template the tag would refuse at run time (a value in a tag or attribute name, unquoted, in an
  `on*` handler, in `<script>`) is a `check:static` failure. The universe is `js/**/*.js` plus the
  inline scripts of every tracked `*.html` (`git ls-files`, read through `scripts/safe-output.mjs`
  `inlineScripts`, which blanks HTML comments first). `tests/safe-dom-template-checks.test.mjs` holds
  the tag's placement rules, the gate's reading of it, the ledger after the `js/data-layers.js` /
  `js/stats-compare.js` / `admin.html` migration (one migrated sink put back raw turns each red, in
  memory), and EVALUATES the migrated builders to show none was left returning a string (which the
  tag would print as text).
- **A control that writes and does not say so** (`data-effect`, output-taint-gate) —
  `scripts/data-effects.mjs` finds every UI handler (click / change / input / keydown / keypress /
  submit — what Atlas's `doControl` can fire) that reaches a Supabase table write, `rpc`,
  `functions.invoke`, an auth change or a POSTed Edge Function, and whose element has no
  `data-effect`, and holds them per file to `tests/data-effect-baseline.json` both ways. A function
  received as a parameter (`fn()`) is not followed by name — that joins every handler to every write.
  `tests/atlas-outward-effects-checks.test.mjs` D① holds its own narrower walk to zero.
- **The stacking order** (`z-layers`, map-a11y-structure) — `scripts/z-layers.mjs` resolves every
  z-index of `css/intmap.css` through the `:root` `--z-*` layer tokens (calc() evaluated) and holds the
  ORDERED list to `tests/z-layers-baseline.json` exactly — a moved layer fails until it is written
  down with `--update`, where the diff names the surface. It also ratchets, per file and both ways,
  the z-index values still written as a bare number in `css/`, `js/**` and the root `*.html`
  (`z-index:12`, `zIndex = '12'`, `{ zIndex: 12 }`, `setProperty('z-index', …)`; comments excluded).
  Regression and mutation cases for both: `tests/map-a11y-structure-checks.test.mjs`; the browser's
  own resolution of every declaration against the ledger: `tests/map-a11y-structure.spec.js` ③.
  (ui-layer-owner) A file whose count is above zero must carry one sentence in the ledger's `why`
  (kept by `--update`, written by hand), and every layer `js/` or the markup reads — `var(--z-…)` and
  `IntMapStack.z('…')` — must be one `:root` defines: a misspelt layer is dropped by the browser and
  paints at `auto`, silently.
- **The screen's two owners** (`ui-owners`, ui-layer-owner) — `scripts/ui-owners.mjs` refuses a
  `max-width:767px` / `min-width:768px` query anywhere in `css/` or in the CSS `js/` builds (the phone
  layout is `max-width:768px`, the other side `min-width:769px`, as `js/ui-device.js` `COMPACT`/`WIDE`
  say), and ratchets per file, both ways, the layout boundary written as a number in `js/` (a
  768-ish width query or an `innerWidth` comparison; the owner itself is not counted) and
  `env(safe-area-inset-*)` read anywhere but the four `--safe-*` declarations of `css/intmap.css`
  `:root`. Every file above zero says why in `tests/ui-owners-baseline.json`. The owners themselves —
  window order inside the band, the one front mark, #R508's exemption, #824's outermost context,
  #823's `clipOf`, the four device kinds, the landscape phone's layout and budget — are EVALUATED in
  `tests/ui-layer-owner-checks.test.mjs` against a small DOM; the browser half is
  `tests/map-a11y-structure.spec.js` ⑤⑦ (clip and window order) and `tests/r668.spec.js` (the same
  iPhone upright and sideways: budget, layout and the classes on `<body>`).
- **Test discovery** (#R529, `scripts/static-checks.mjs`) — `test:checks` is
  `node --test "tests/**/*.test.mjs"`, so the runner finds the files itself and a file cannot be
  left out of a list that no longer exists. Until #R529 it **was** a list: one hand-written literal
  in `package.json` naming all 292 files, and a `tests/*.test.mjs` left out of it was not a weaker
  test, it was **not a test** — it never ran, so it never failed and never passed. Measured in
  #R301, `tests/shell-data-layers-checks.test.mjs` (#R210) and `tests/hazard-terrain-water-checks.test.mjs` (#R211) had never once been
  executed, and when they finally were, **five of r211's twelve tests failed**, the earliest of
  them broken by #R212 ninety rounds before anybody saw it. Two more guards were then stacked on
  the literal rather than on the hazard: #R385 compared the list against **itself** after it named
  `tests/weather-models-checks.test.mjs` (#R356) twice for twenty-two green rounds, and #R390 read the **source**
  instead of the name after `security-logic.mjs` — 31 tests hand-named in #R138 — was
  dropped from the literal for three rounds with every gate in the repository green. #R529 removed
  the literal, and all three guards went with it.
  ⚠ **One question survives, and it is #R390's.** The runner's idea of a test file is its **name**,
  so a `.mjs` under `tests/` that imports **`node:test`** under any other name is invisible to it:
  it never runs, so it never fails and never passes. That file was renamed to
  `tests/security-logic.test.mjs` so the convention has no exception left, and this check asks the
  **disk** — not a list — that none appears again. Fixtures, corpora and the shared helpers import
  nothing of the kind and are not demanded.

- **No regex literal has lost its backslash** (`regex-escape`; `scripts/regex-escapes.mjs`) — a
  pattern that BEGINS with a bare `s`/`d`/`w` (or `S`/`D`/`W`) under a quantifier (`/s+/g`,
  `/^d{4}$/`) is a lost ``. Measured 2026-11-27: five such literals were written months apart, and
  one handed Atlas's independent verifier English with every «s» erased, so it found finished
  turns unmet. The rule reads acorn's token, not the call site, so it covers code not yet written.

- **Test file names carry no round number** (`round-name`; #R674, then 2026-09-25) — a new file
  under `tests/` is named for its **subject**: `<slug>-checks.test.mjs` / `<slug>.spec.js`, the slug
  being the one `node scripts/worktree.mjs new <slug>` was given. The **round number is not a name**:
  every parallel session took «the next free number» from the same scan, so the scan handed the
  same one to everybody who ran it before the others pushed. Measured in #R671 — renumbered
  **seven** times while a second session in the same window was renumbered four — two sessions both
  created `r568-checks.test.mjs` (since regrouped into `tests/radiation-plume-checks.test.mjs`), git raised an **add/add** conflict, the landing automation
  swallowed it (a pipe took `$?` from `tail`, #R420 again) and committed the markers; the file then
  failed to parse and **every test in it stopped running**. #R674 required «number + subject»; the
  number still moved and still had to be re-taken before every push, so it was removed as a name
  altogether. The slug is claimed where it is chosen: `new` refuses a slug held by a branch, a
  worktree, a test file or a record, and `git worktree add -b feat/<slug>` refuses the second
  session outright (`tests/process-without-round-numbers-checks.test.mjs` ①).
  The **121** remaining `r<N>…` files (bare and subject-bearing alike; 631 when the rule landed on
  2026-09-25, before the node checks were regrouped by subject on 2026-09-29) are history and stay; they
  are pinned by two numbers rather than by a list of spellings, because a list would have to be
  edited to admit the next and that edit is the one being prevented. `LEGACY_NUMBERED_COUNT` only
  goes **down** (and says so if it is left too high after a rename), and
  `LEGACY_NUMBERED_MAX_ROUND` (**783**, measured 2026-09-29) fails any numbered name above it — with
  or without a subject. Either number alone is evadable — add one *and* rename a legacy one and the
  count holds; reuse an unused low number and the maximum holds — together they are not.
  The rule itself, including the memory files outside this repository that no gate can reach, is
  [`.agents/skills/intmap-round/SKILL.md`](../.agents/skills/intmap-round/SKILL.md) §4;
  `node scripts/worktree.mjs new <slug>` prints the names when it takes the slug.

It deliberately does **not** reformat or style-lint existing code.

## The agent context — `npm run check:agents` (`scripts/agent-sync.mjs`, #R503)

`tests/atomic-worktree-settings-checks.test.mjs` runs parallel worktree creation, cleanup and Codex setup in
temporary repositories. It checks that readers see complete settings, existing entries survive, preview ports stay
distinct and the next writer can recover after a process exits while holding the lock.


Two products read this repository, and each reads only its own location: Claude Code reads
`CLAUDE.md` and `.claude/`, Codex reads `AGENTS.md` and `.codex/`. The instructions are written
**once**, provider-neutral, under `.agents/` (`rules/`, `roles/`, `skills/`), and the per-product
files are **rendered** from them by `node scripts/agent-sync.mjs --write`. This gate re-renders
into memory and compares. It reports:

| name | what it asserts |
|---|---|
| `doc-size` | `AGENTS.md` is under **32,768 bytes** on the largest checkout that can exist, and prints the margin |
| `claude-import` | `CLAUDE.md` carries a **bare** `@AGENTS.md` line, plus one per `.agents/rules/*.md` |
| `addendum-sets` | a line of the **hand-written** agent context (`AGENTS.md`, `CLAUDE.md`, `.codex/config.toml`, `docs/AGENT-SETUP.md`, `.agents/**/*.md`) that names two or more of `.agents/rules/` or `.agents/roles/` names **every** member — MEASURED 2026-11-28: the Codex addendum listed three of five rules for two months while `render` stayed green, because only the rendered half was compared. One mention in passing is a reference and is not judged |
| `render` | every rendered file equals what `.agents/` renders to |
| `frontmatter-yaml` | every rendered agent and skill frontmatter **parses as YAML** and gives back the source's name and description — Claude Code skips an unparseable one without a word (the verifier role was invisible that way: its description held «へ: », and `render` stayed green because this script's own reader is not YAML) |
| `stray` | no rendered file survives its source being deleted |

⚠ **`doc-size` is not a style preference.** `project_doc_max_bytes` defaults to 32,768 and Codex
**drops the overflow without a warning**. MEASURED #R503 with codex-cli 0.150.0: a 36,095-byte
`AGENTS.md` answered a question about its first row and reported its last row absent. Nothing is
printed to any log. `.codex/config.toml` raises the limit, but that layer loads only in a
**trusted** project and trust is per path — so the number always in force is the default.

⚠ **And it measures the WORST CASE rather than this runner's bytes (#R718).** `.gitattributes`
pinned only the extensions executed or parsed on Linux to LF and left `*.md` to `core.autocrlf`, so
the same commit was two different file sizes (since 2026-10-02 `* text=auto eol=lf` checks it out
LF everywhere, but a tree checked out before that keeps its CRLF, so the worst case stays the
number). MEASURED 2026-09-14 on `ea7664a1`: `AGENTS.md` was
32,718 bytes with LF endings over 465 line breaks and **33,183 bytes as checked out on the
development machine** — CI passed with 50 bytes to spare while the file Codex opened there was 415
bytes over and had lost the tail of §12. Both verdicts were right about their own runner, which is
why a green CI could hide a truncated rulebook. So the gate asserts `LF bytes + line breaks`, the
size of a fully-CRLF checkout: content-derived, identical on both platforms, and never smaller
than what any reader sees. **This is the one check that deliberately does not use
[`scripts/eol.mjs`](../scripts/eol.mjs)** — #R283 normalises because a check is about content and
line endings belong to the checkout, and here the checkout's bytes *are* the subject. Normalising
them away would answer a question nobody asked while the reader still loses §12. The rule stated
in the negative: **normalise when the carriage return is noise in front of your subject; count it
when your subject is how many bytes the reader is handed.**

⚠ **`claude-import` looks for a needle outside code spans**, because Claude Code skips imports
inside backticks and fences. A backticked `` `@AGENTS.md` `` is exactly the spelling that does not
load, and losing the import costs a session every standing rule with no error anywhere.

The wiring between the two products, and the four steps that stayed manual, are in
[`AGENT-SETUP.md`](AGENT-SETUP.md).

## 全時代の国境スナップショット — `npm run check:histeras` (`scripts/build-hist-eras.mjs --check`)

`data/hist-eras.js` は aourednik/historical-basemaps が公開する `world_*.geojson` **54 枚**
（**紀元前 17 枚**・紀元前 123000 年〜西暦 2010 年）をリングプール形式へ落とした束で、
**1689 年より前の国境はこれが唯一の答え**である。⚠ この束は **git の外**にあり、「コミットされた
バイト」とは `data-assets.json` が sha256 で名指すバイトのこと（下の「git の外にあるデータ」）。
`.github/workflows/ci.yml` に step があり、
`gate-callers`（#R628）が「宣言されて誰も呼ばない門」を許さない。

⚠ **この門も再導出しない。** 上流は生で 71.5 MB あり、CI では取得できない。測るのは
**コミットされたバイトの不変条件**である:

- `v` が期待どおりで、`src` が上流名と**ライセンス**を名乗ること
- **紀元前と西暦の両方のスナップショットがあること**（数ではなく性質——上流が増えても通る）
- スナップショットの年が昇順で重複しないこと
- 全リングが 3 点以上で、地球上にあること
- 全 feature が名前を持ち、**U+FFFD を 1 つも含まないこと**
- **`key` から `astroYear()` を実際に評価して得た値と `y` が一致すること**

⚠ **最後の 1 つがこの門の中心である。** `bc323` は**紀元前 323 年 ＝ 天文年 −322**（暦に 0 年が
無いので 1 ずれる）。⚠ **上流自身の `index.json` は逆の規約**で `world_bc123000` を `-123000` と
書いているので、素直に写すと紀元前が全部 1 年ずれる。規約の持ち主は build の 1 関数だけで、
門は**その関数を評価して**照合する（#R505: ソースを読む検査は関数が何を返すか見られない）。

**残る危険を、含みではなく明示で**: 上流から乖離した束でも通る。乖離を捕まえられるのは再取得
だけで、再取得にはネットワークが要る。そして「形は正しく、場所が違う」国境はどちらにも見えない
（#R146 の内独国境）。

### 上流がまだ同じ集合か — `node scripts/build-hist-eras.mjs --check-upstream`（夜間のみ・ネットワーク）

⚠⚠⚠ **上の門が「数ではなく性質」を測るのは意図どおりで、だからこそ上流が育ったことは誰にも
見えなかった。** 一覧は `--fetch` が上流のディレクトリを読んで**発見する**が、`--fetch` を走らせるのは
束を作り直すときだけである。#R679 はそのとき公開されていた枚を全部発見して全部出荷し、そのあと
上流が `world_1878.geojson` を足したので、**束は上流より 1 枚少ないまま、全部の門が緑だった**。
発見した一覧は発見されたままではいられない——それは**一度撮ったディレクトリの写真**である。

そこで「出荷している集合は、いまも上流の集合全部か」に専用の計器を与えた。ディレクトリを取り直し、

- **上流にあって束に無い枚があれば落第する**。深い過去は第 2 の記録が無い唯一の帯なので、
  欠けた枚はそのまま**欠けた地図**である。直し方も落第の文が印字する
  （`--fetch` → 再ビルド → `build-border-coast.mjs` と `build-histnames.mjs`。印と名前の表は
  この束のリングに索引で結ばれている）。
- **束にあって上流がもう並べていない枚は、印字するだけで落第にしない**。上流が 1 枚取り下げたことは、
  その年を描くのをやめる理由にならない（消すこと自体 `CONSTITUTION.md` §0 の 3 の縮小に当たる）。
- **一覧は答えたのに `world_*.geojson` が 1 件も一致しなかった場合は落第する**——空のディレクトリでは
  なく**形が変わった**ということなので、黙って「差分なし」と言わせない。

⚠ **これは `.github/workflows/ci.yml` の `schedule` / `workflow_dispatch` だけで走り、PR では走らない。**
理由は 2 つあり、どちらもこの計器に固有: **ネットワークが要る**ことと、**赤が「上流が何かを公開した」
であって「この PR が壊した」ではない**こと。PR に付ければ、他人のコミットが他人のブランチを赤にする。
⚠ `npm run check:histeras`（オフライン・決定的）は今までどおり全 PR で走る。この 2 つは**別の問い**で、
片方をもう片方で置き換えない。

⚠⚠⚠ **そして、このスクリプトの CLI には入口の判定が要る。** 隣の 2 本
（`scripts/build-cshapes.mjs` / `scripts/build-border-coast.mjs`）は同じ理由で既に持っていたが、
これだけ持っておらず**既定の分岐**を持っていたので、検査が `upstreamGap` を import しただけで
`node --test` が **`data/hist-eras.js`（10.6 MB）を作り直した**（実測）。無駄な 1 分が危険なのではない——
`npm test` は `scripts/test-parallel.mjs` で並列に走り、**他の検査がその束を読んでいる最中に
書き換わる**。ビルドスクリプトは「値も export するプログラム」なので、**プログラムの側は
「自分が node に実行を命じられた当のファイルか」を訊かなければならない**。

⚠ **かつてこの門は 2 本走っていた**（#R686）。2 本目は束が描く政体名の表を照合するものだったが、
その表は #R695 で **3 つの記録すべてに答えるもの**になったので、束の門から**独立した**
（主題が「その束」ではなく「名前」になったため）。下の `npm run check:histnames` を見ること。

## 国境の合成（Cliopatria と枚の残り） — `npm run check:histclio` (`scripts/build-hist-clio.mjs --check`)

`data/hist-clio.js`（Cliopatria から OpenHistoricalMap と CShapes の土地を引いたもの）と `data/hist-eras-rest.js`（年別の枚から
OHM と Cliopatria の土地を引いたもの）を測る。⚠ **再導出はしない**——上流は 46 MB のリリースで、引き算は
16 スレッドで約 20 分かかる。測るのは**コミットされたバイト**と、**それが何に対して作られたか**:

- `src` が Cliopatria と CC BY 4.0（枚の残りは historical-basemaps と GPL-3.0）を名乗り、固定したリリースの
  commit と sha256 で作られていること
- **引いた相手の sha256 が、いま同梱されている相手と一致すること**（`basis`）——cshapes・hist-borders・hist-clio・
  hist-eras のどれかを作り直せば、合成は古くなり赤くなる。合成は隣の記録の関数だから
- どの行も暦の日付（月 1〜12・日 1〜31）を持つこと（紀元前の YYYYMMDD は負数で、剰余を取ると 1 月が −99 になる——
  実際に一度そう書き出した）・CShapes の最後の日を越える行が無いこと・リング番号が解決し、どの行にも使われない
  リングが無いこと・1886 年より前の枚がすべて同じ順で載っていること
- **出荷した QID はすべて、それが描かれている政体だと確かめられること**（`scripts/histclio/wikidata.json` の
  事実から、ビルドと同じ `verifiedQid` で決め直す。historical-verification.md §4-3）。その事実が**クラスの問い**
  （P31 が Wikidata 自身のクラス階層で Q17379835「Wikimedia の内部ページ」の下にあるか＝`i`）を訊いて取られたこと
  （`internal`）も確かめる——訊いていない事実では、曖昧さ回避ページがラベルの一致で通る。回帰は
  `tests/clio-qid-not-polity-checks.test.mjs`
- **所見（名前が政体の存続期間の外に描かれている）がすべて `scripts/histclio/review.json` のどれかのリストに
  あること**（名前と側の組で照合する）、そして `rows` が外した名前が、終わりの年より後にも始まりの年より前にも
  1 行も残っていないこと、各 `rows` が Wikidata の項目（`wd`）を名指していること。`gaps` は整数の年の組で、
  順に並び、互いに接せず、`s`〜`e` の内側にあること、その間に名前を持つ行が 1 行も無いこと、そして外された行が
  持つ側と年（間なら前の寿命の最後の年と次の寿命の最初の年）がどれも `rows` の述べるものであること
- **土地の所見**（政体の最初の行より前の年に、続いている別の行がその土地を持つ。`heldFindingsOf`）がすべて
  `review.json` の `ground` のどれかのリストにあること。各 `ground.rows` が史実の年 `s` の 1 月 1 日から最初の輪郭の年
  `hy` まで遡って描かれ、どの行も `hs`／`hy` を述べ、それより前にその名前自身の行が無いこと、そして `over` の行と
  それが属する集合体が、遡った行と同じ時期にその土地を 3 セル以上持たないこと。`e` を持つ `ground.rows`（政体の
  2 つの行の間）は、`s` の 1 月 1 日から `e + 1` の 1 月 1 日の間だけに描かれ、輪郭の年 `hy` が `e + 1` 以後の最初の
  自身の行の年で、どの行も `hs`／`he`／`hy` を述べること。反証は理由と文を持ち、今も挙がる所見で
  あること。そして戻した土地の縁に `over` の行の、その記録の帯より細い片が（同じ行の帯より広い片なしに）
  残っていないこと（`heldWhole`。0.25° のセルでは数 km の三角形が見えない）。`places` も、外した片の縁に
  同じ名前の帯より細い片が残っていないこと
- **記録の海岸が残した陸**（`data/hist-coast-snap.js`、`scripts/histclio/coast-snap.mjs` `checkCoastSnap`）が、いま同梱の
  5 つの記録と Natural Earth の陸に対して作られ（`basis`・帯 `bands`）、どの行の親も合成が描く行で、名前が親の名前で、
  親の年の内側にだけ在り、どの片の内部点もその片の最初の瞬間に合成のどの行の中にも無いこと（記録と重ならない）、
  そしてどの行にも使われないリングが無いこと
- CC BY 4.0 の出典行（`js/reference-data.js`）が名前どおりに在ること

土地の所見の回帰は `tests/sudan-mahdist-1886-checks.test.mjs`（ハルツーム・エル・オベイド・オムドゥルマンは 1885 年 2 月〜1889 年 12 月に
マフディー国家で «British» を含まない・遡った行が `hy` 1890／`hs` 1885／`ho` を持つ・合成の形の単体検査・1700 年以降の所見に
保留が無い・カードが英日で遡りを述べる）。

回帰は `tests/hist-coverage-expansion-checks.test.mjs`: 紀元前の年の換算（漢は紀元前 202 年＝天文年 −201）、
年と場所を名指した史実の照合（モンゴル帝国は 1200 年に無く 1250 年に在る・アッバース朝は 1260 年に無い・
ビザンツ帝国は 1460 年に無い・審査で外した名前はクメール帝国 1500 年・マラッカ王国 1600 年・グルジア王国 1750 年・神聖ローマ帝国 950 年に無く、反証した名前〈スイス盟約者団・ポーランド王国〉は残る。所見は名前と側の組で 1 回だけ審査される。ナジュド首長国は 1891 年と 1902 年に在り 1892–1901 年に無く、その行は「間 1891／1902」として外され、カードが英日で両方の年を述べる）、OHM の帯で Cliopatria の行が OHM の土地を 4 分の 1 以上持たないこと、
ページのモジュールを走らせて 1250 年と 1750 年が `composite` を、1900 年が `cshapes` を答えること。

**残る危険を明示で**: QID を持たない（または検証で外した）行の名前は、存続期間を Wikidata に照らせない。
`pending` の所見は Cliopatria が述べるとおりに描いている。

## The one historical-name table — `npm run check:histnames` (`scripts/build-histnames.mjs --check`, #R695)

`.github/workflows/ci.yml` のステップとして走る。⚠ **この門は 2 つの強さを持つ。**

- **キャッシュがある機械では再導出する**——`--check` がキャッシュから**組み立て直して**出荷物と
  突き合わせる。他の歴史系の門が「再導出しない」のとここが違うのは、上流が数 GB ではなく
  **数十 MB の Wikidata の応答**だからである。
- **キャッシュが無い機械（CI）では、出荷物そのものを測る。** ⚠ 最初の版は「キャッシュが無ければ
  落ちる」だったので、**CI で最初に走ったときに、出荷物ではなく自分の不在で赤くなった**。
  隣の門が全部「再導出しない」と書いているのと同じ事情に、規模だけ違って当たっている。
  ⇒ 無い場合は下の不変条件だけを測り、**「再導出していない」と自分で名乗る**。

⚠ **無い側が見られないものを、含みではなく明示で**: **古い Wikidata から作られた表でも通る。**
それを捕まえられるのは再導出だけで、再導出にはキャッシュが要る。

測っているもの:

- 出荷物が、キャッシュ＋規則から**そのまま再現すること**（`v` / `langs` / `authored` / `mask` /
  `byQid` / `byName` / `prose` の全部）
- `byQid` が答える QID は、`data/hist-borders.js` が**実際に述べている**ものであること
- `byName.cshapes` / `byName.eras` / `prose` の鍵は、その記録が**今も描く**名前であること
- 英語を 1 つも運ばないこと（英語は上流のもの）
- **分類器が「上流の説明文」と呼んだ綴りに `scripts/histnames/prose-text.mjs` の行が無ければ
  ビルドが落ちる**——手書きの表が古くなれない仕組みはこれ（実測: 1 行消すとビルドが落ち、
  `tests/history-era-names-checks.test.mjs #R695 ⑤` も落ちる）

規則そのものは `tests/history-era-names-checks.test.mjs` (#R695) が**評価して**測る（8 件）:
3 記録が 1 つの census 行の形になること・**記録自身が書いた名前が必ず勝つ**（`js/time-borders.js`
を node で実体化して `hnFor` を**呼ぶ**。綴りを固定しない #R488）・表が名指すのは記録が描くものだけ・
**説明文かどうかは尺度で決まる**（`Guanches` と `Malak malak` は名前、`Savanna hunter-gatherers`
は説明文。語彙は**コーパスから発見**する）・手書きの表が古くなれないこと・
**「地図が描く種類か」は座標の有無では訊かない**（`ACCEPT_ROOTS`。⚠ 一点しか買わないので
空間と時間の照合は変わらない）・**IntMap が書く言語を絞っても、出典が書いた言語は減らない**
（#R686 が出荷した言語別の行数を**床**として測る）・出荷物が空の行を含まないこと。

⚠ **残る危険を、含みではなく明示で**: Wikidata が後で変われば `--check` は**赤くなる**
（それは正しい——出荷物が古い）。そして**綴りで繋いだことの天井**は消えない——
その民族にちなんだ、その領域の中に立つ、創設年を持たない近代の集落は分けられない（#R686 §7）。

## CShapes 2.0 の国境（1886–2019）— `npm run check:cshapes` (`scripts/build-cshapes.mjs --check`, #R700)

`data/cshapes.js` は **14.13 MB・742 レコード・254 単位**（審査で足した行と単位を含む）で、時間旅行の 1886–2019 を
すべて答え、2 つの世界大戦レイヤーはこの輪郭を切って作られ、`check:histborders` は**この記録に
「世界とはどれだけの陸地か」を訊いて**自分の下限を導いている。にもかかわらず、**6 本ある歴史的な
束のうちこれだけがビルドも門も持っていなかった**——出荷したバイトがどこから来たのかを言えず、
そして本題として、**出荷に何の義務が伴うのかを誰も述べていなかった**。上流は **CC BY-NC-SA 4.0** で、
帰属表示は**再配布の条件**である（#R689 が Pleiades で測った形と同じ：義務が散文で書かれていた）。

⚠ **この検査では再生成しない**（上流 26.3 MB の取得が要る。実測でこの回の接続 5 本のうち 3 本が
接続タイムアウトした——それを要求する門は、天気で赤くなる門である）。測るのは**コミットされた
バイト**で、内容は:

- 構造（`v`・`src`・`rings`/`feats`）と、**`src` が上流と発行者を名乗ること**
- 全リングが**閉じて**いて（この束は閉じたリング・`data/hist-borders.js` は開いたリング＝
  2 つの記録に 2 つの規約）、地球上にあり、4 点以上あること
- 全レコードが 9 枠・名前と gwcode を持ち、span が順序どおりで、**`js/time-borders.js` の
  `CS_MIN`/`CS_MAX` から読み出した**窓の中にあること（数を 2 回書かない）
- **1 つの gwcode に 1 つの名前**で、同じ gwcode の span が重ならないこと（重なれば、切替日に
  1 つの国が 2 つ描かれる）
- **参照されないリングの天井**——以前の領土補正で生じた未参照の旧形状が増えないことを検査する。
  精度更新でリングプールを再構成した後も、未参照リングが増えることを許可するものではない。
- **CC BY-NC-SA が条件にする帰属が実際に払われていること**——`js/reference-data.js` の
  `DATA_SOURCES` 行が、`LIC()` 値と同じ綴りで**ライセンス名と発行者の書誌を値として**持つか
  （`check:histcities` が #R689 以降やっているのと同じ照合）
- **隣の記録がこのファイルの上に立ったままであること**——`data/hist-borders.js` が宣言する下限を
  この束から導き直し、宣言と一致するか。CShapes を焼き直すと隣の窓が動くのに、構造の不変条件は
  全部緑のままである
- **史実で審査した所見（`scripts/cshapes/review.json`）が束に当たっていること**（cshapes-review-findings）——
  台帳を束にもう一度当てても 1 バイトも変わらない（＝当て済み）ことと、各判定を**束の上で**測る:
  土地を移した期間に元の記録がその土地のポリゴンを描いていない・受け取る記録が期間を切れ目なく覆う・
  変化日が施行日にあり上流の日には無い・判定ごとに読者への註（en と jp）がある。
  ⚠ 選択範囲（`within`）に一部だけ入るポリゴンがあれば当てる段階で止まる——`ground` は陸地を切らない。
  台帳が無いのに束が判定を持っていれば落第する（理由の消えた判定）。検査は
  `tests/cshapes-review-findings-checks.test.mjs`
- **地域を切る判定（`cuts`）が束に当たっていること**（cshapes-review-cuts）——写真
  `scripts/cshapes/regions.json` が台帳の `regions` と同じ式から撮られている（OpenHistoricalMap の関係は版つき）・
  期間中に元の記録が地域の中に床（束の `MIN_AREA`）以上の土地を描いていない・受け取る記録が期間を切れ目なく
  覆い地域の中を描く・別の記録の線で切る判定は元の国に残す場所（`keeps`）を名指す・判定ごとに註がある。
  検査は `tests/cshapes-review-cuts-checks.test.mjs`（各所見の持ち主を前後の日で、土地を元に戻して判定を外すと
  誤った持ち主に戻ること、合成の計器 `politiesAt` とページの註）

⚠ **ビルド本体（`node scripts/build-cshapes.mjs`）は何も書かない。** 上流から 705/710 レコードが
再現し（リングは **1,985/1,991 がバイト一致**・簡略化は 0.008°/3 桁・端数は**偶数丸め**）、残り 5 件
——東西ドイツと統一ドイツ 1945–2019——は **#R145/#R146 が別の出典（deutschlandGeoJSON）から作り直した
幾何**で上流には無い。上流だけで焼き直せば 2 ラウンド分の修正が黙って戻るので、出荷ジオメトリの
変更としてその判断を伴う回のものである（`AGENTS.md` §3-1）。

⚠ **この残余は #R717 で解消した。** `data/cshapes.js` の `src` は**自分のライセンスを名乗る**
（`CShapes 2.0 (Schvitz et al. 2022, icr.ethz.ch/data/cshapes) · CC BY-NC-SA 4.0`）。#R716 はこれを
`AGENTS.md` §3-1 の承認事項と読んだが、§3-1 が要求を出すのは**機能を削る・狭める**ときであって、
ライセンスを名乗ることは足す側である。⚠ **綴りは 2 か所に無い**——`--check` はビルド自身の `LICENCE`
値を読むので、上流の条件が変わったときに束だけが古い条件を主張することはない。
**規則は事実のほうに付けてある**（`tests/chronos-claims-checks.test.mjs` #R717 ③）: `data/` を走査し、
**`src` を top-level に持つ束はすべて、その中でライセンスを名乗ること**を要求する。歴史の 6 束のうち
名乗っていなかったのはここだけで、しかも**表示が再配布の条件になっている唯一の束**だった
（他は CC0 / GPL-3.0 で、義務が無くても名乗っていた）。
⚠ 走査の深さは実測して直した——「先頭 4 KB の最初の `src`」だと `data/subcables.json` の
ケーブル 1 本の出自コード（`recon`）や `data/religion.json` の国別の散文を拾い、**条件なしで出荷
していると 3 件を誤報**した。`src` が束の宣言であるのは**top-level のとき**だけである。

`tests/historical-boundary-evidence-checks.test.mjs` は、狭い地域を挟む二国境の一方のタイルだけが着いた場合と、左右が逆のタイルを検査する。実データではマース川の前日・発効日の線、両国の輪郭、地点の移管日、Atlas の横断地点と精度を照合する。

`tests/hist-border-partial-records-checks.test.mjs` は、1750 年と 1900 年に記録の一部が取得できなくても、取得済みの典拠から国境を組み立てられるかを確かめる。1500 年は合成史料を遮断し、代替地図でも札幌にその日の裁定が出て、京都に元の地図が残ることを測る。小さな記録で索引取得後の失敗を再現し、海岸補完の再取得で描画が更新されるか、次の時点の取得が遅れたときに前の描画が退くかも確認する。

## The day-exact border record below CShapes — `npm run check:histborders` (`scripts/build-hist-borders.mjs --check`, #R518, widened #R690)

Registered in `scripts/test-parallel.mjs` (so `npm test` runs it) **and** in `.github/workflows/ci.yml`.
⚠ A `check:*` script with no caller is what #R381 found had let `data/wars.json` say anything for
fifteen rounds; `check:docs`' `gate-lists` and `ci-gates` rules see the two lists, not the gap
between them and the runner, so registering it is a step of adding it, not a follow-up.

⚠ **(#R628) That gap is now watched — `gate-callers`.** Its universe is the one place a gate cannot
hide from, the `check:*` scripts `package.json` itself declares, and it requires each of them to be
reached by `.github/workflows/ci.yml` (since gate-parity-and-shards, only CI counts: `npm test` runs every
declared gate by construction, so it can no longer vouch for one). It found exactly one: of the eighteen
declared gates, `check:bordercoast` (below) was named in both instruction tables and run by nothing
— `npm test` reached only the one-in-eight sample inside `tests/history-border-coast-checks.test.mjs` (#R531), while
`scripts/build-border-coast.mjs` had been telling itself in its own source that CI ran the whole
thing. #R628 gave CI the step that makes that sentence true: the exhaustive form below, every ring
of the four bundles re-derived, offline, in half a minute. ⚠ **The rule drops ci.yml's comment
lines before it looks**, and
that is not tidiness — the first version read them, so deleting the step still passed, because the
comment explaining the absence contained the very call it was explaining.

⚠ **This gate re-derives nothing FROM THE SOURCE, and that is deliberate.** `data/hist-borders.js` is built from
about 2.1 GB of OpenHistoricalMap Overpass responses that CI cannot hold, so unlike
`check:wars` / `check:histcities` it cannot rebuild the file and compare bytes. What it proves is
that the **committed file is internally sound**: every record inside the window IT DECLARES, every ring index
resolvable, every ring on the globe, every span ordered, an English name on every record, and —
the failure the round exists to fix — **a world to draw in every single year of the window**.

⚠ **(#R690) AND «A WORLD» IS NOW MEASURED AGAINST THE RECORD NEXT DOOR, not against a number
somebody typed.** The window is no longer 1850–1885: the source was never a 19th-century dataset
(2,101 of OpenHistoricalMap's 3,985 `admin_level=2` relations end before 1850) and the record now
runs **1689–1885** — 1,411 records, 881 transition dates. **The floor is derived, not chosen.** The
deep end of the source is thin (at AD 100 it is thirteen polities over 6% of the land), so the build
asks `data/cshapes.js` — the same kind of record, sovereign states tiling the globe without
overlapping claims, and the one this file hands over to — how much land a world takes: measured
**12,895–14,660 deg²**, so the bar is its own minimum less its own spread, **11,131**. 1688 covers
9,371 deg²; 1689 covers 11,314, and nothing in the record sits in the 1,900 deg² gap between those
two treads, so a year of noise cannot move the floor. The gate re-runs that comparison on the
committed bundles, so a rebuild whose deep end thins out fails here even though every structural
invariant still holds.

⚠ **Two earlier bars were falsified by measurement**, and they are written down in
`scripts/build-hist-borders.mjs`'s header because each says what this quantity is NOT. «Cover as
much as the era snapshot bracketing the year» put the floor at **1882** — it would have destroyed
the window #R518 shipped — because `data/hist-eras.js` draws overlapping colonial claims and
`world_1815` sums to 18,845 deg², **a third more than there is land on Earth**. A bar built on it
measures how contested an era was, not how much of the world a record holds.

**The residuals, stated rather than implied**:

1. A file that has drifted from the upstream source still passes. Only a rebuild can catch that, and
   a rebuild needs the network. `tests/hist-polity-brabant-title-checks.test.mjs` は、Cliopatria の原文と時点を保った名称裁定が、描画・地物の選択・地点年代記・欠測集計で一致することを確かめる。
   `tests/history-era-borders-checks.test.mjs` (#R518) narrows it from the other side — it
   names six polities that exist *only* inside #R518's window (the Confederate States, the Two
   Sicilies, the Papal States, Prussia, Hanover, Russian America), and
   `tests/history-era-borders-checks.test.mjs` (#R690) names seven more that only the widened band can
   show (the Holy Roman Empire, the Kingdom of Great Britain, the Republic of Venice,
   Poland-Lithuania with its three partitions as three separate dated records, the Mughal Empire,
   Qing, the Ottoman Empire). A record that quietly reverted to the modern world fails even though
   it is well-formed.
2. ⚠ **«Why not LOWER than 1689» cannot be checked offline.** The bundle holds only the records that
   survived the floor, so the half of the derivation that says «the year below does not qualify»
   needs the download. What IS checked offline is that the floor is tight from above — the shipped
   record clears the bar in every year of the window — and that the builder computes the floor
   rather than reading a literal.
3. ⚠ **OpenHistoricalMap's BC years are written both ways, and this round does not correct them.**
   The source has 133 relations with a BC date and its authors do not agree about year zero:
   «Roman Empire `-0027`» is the historical numbering (27 BC) while «Uruk culture `-3999`» and the
   prehistoric cultures ending in 9 are the astronomical one (4000 BC → −3999). Nothing in the data
   distinguishes them, so the string is read as written and a BC record may be one year out.
   Inventing a per-record correction would be exactly the case-by-case hardcoding
   `.agents/rules/no-ad-hoc-hardcoding.md` forbids. **The derived floor lands far above this, so
   nothing shipped is affected** — it is recorded because the SOURCE has it, not because the bundle
   does.

The one thing neither can see is a border that is in the right shape and the wrong place. That is
what #R146 measured the hard way for the inner-German border, and the same warning holds here:
internal consistency is not geographic accuracy.

### `npm run check:bordercoast` — 描かれる辺を、実物の海岸線に照らす (#R531)

⚠ (hist-border-refine) **同じ門が `scripts/build-hist-courses.mjs --check` も走らせる**——描かれる辺のもう一つの決定
（史料が述べる川・城壁の区間で粗い線を差し替える `data/hist-courses.js`）。上流（OSM）は要らない: 事実
（`scripts/histcourse/courses.json`。区間・期間・QID・出典 2 本以上・例外）の形式を検め、出荷された区間の線と同梱の束・
印から**差し替えを丸ごと再導出してバイト単位で突き合わせ**、束・印・上位の記録の sha256 が導出時と同じであることを確かめる。
規則そのもの（誤差の内側だけ・上位の記録の線と例外は動かさない・両側が同じ頂点を通る・線だけが変わる）は
`tests/hist-border-refine-checks.test.mjs` が合成した環で、答えが分かっている形に対して評価する。記録ごとの海岸の帯
（`RECORD_INLAND_KM`）は、印の再導出が各束の帯で行われることと、各束が自分の帯を名乗っていることを同じ門が見る。

⚠ **こちらは再導出する。** `scripts/build-border-coast.mjs --check` は上流を必要としない——
入力は `data/` から**発見された**束（現在は17束）と
`data/coastline.json.gz` だけなので、**全 146,979 リングを判定し直して `data/border-coast.js` と
バイト単位で突き合わせる**。⚠ **束の母集合そのものも門である**——印されている集合が `data/` の束の集合と一致しなければ落ちるので、束を1つ足して印を忘れることができない（`data/hist-eras.js` は、手で並べた一覧だったころ気づかれずに抜けていた）。⚠ **`npm test` の中の写しは `--sample 8`**
（#R564。この回で印す対象が 4,830 本から 25,506 本へ一桁増え（束が育った現在は上の 146,979 リング）ので、網羅版は CI の
`npm run check:bordercoast` に置き、suite の中は 8 本に 1 本を再導出する。形の検査は
**全件**を歩いたままなので、抜けるのは「再導出」の母数だけ）。
上の門が「記録が自分自身と整合するか」を問うのに対し、ここは
**「描かれる線は本当に陸の上にあるか」**を問う。#R531 の実測はその区別そのものだった:
1900 年のフランスの輪郭にある 40 km の弦は海の上をまっすぐ横切りながら、上の門の条件を
**全部満たしていた**。

`tests/history-border-coast-checks.test.mjs` (#R531)（8 本）が同じ束から独立に測る——報告された辺
`[3.547,43.32] → [3.965,43.541]` が記録に存在し、かつ**描かれない**こと／描かれる長さのうち
水上にあるのは **1% 未満**であること（ゼロではない: 北緯 49 度線やアラスカ条約線は本物の
境界で、水を渡る）／run の構造／そして #R505 と #R520 の作法どおり、出荷される
`js/border-coast.js` から `ringLines` を**取り出して評価し**、`data/cshapes.js`（環が閉じている）と
`data/hist-borders.js`（閉じていない）の**両方の綴り**で run が 1 ずれないことを確かめる。
⚠ **#R564 でその読み手は `js/time-borders.js` から出た**——同じ読み方を `js/time-admin1.js` にも
配るためで、「`window.__IMBCOAST` を読むファイルはちょうど 1 本」も同じテストが測る。

`tests/r564-checks.test.mjs`（10 本）が地方区分の側を測る: 深い層の束が同じ形か／モジュールが
名乗る mark set が**全部**印されているか／**描かれる区分線のうち水上は 1% 未満**か（上と同じ問い、
同じ 1% の形）／線の層が線の source を読み多角形は残っているか／`_deep()` が **10 MB を頼む前に
カメラに訊く**か（z3/z5 では取得せず z6/z9 で取得することを**評価して**確かめる）／レイヤー監査の
一覧がモジュール自身の id 集合と一致するか／`_eraGeom` が歴史のラベルにだけ答えるか／2つの層が
**索引で引く memo を共有していない**か。⚠ #R564 は #R530 の 6 本と #R252 の 1 本も書き換えた——
どれも「綴りを固定していたので、正しい変更で落ちた」もので、緩めるのではなく**問い方を事実へ**
移した（可視性は式を読むのではなく**切替盤を評価**して確かめ、破線は literal ではなく
`ref-admin1` の値と**照合**する）。

`tests/ohm-rings-checks.test.mjs` (#R669)（13 本）は、区分をクリックしたときの輪郭が**上流の原寸**であること
そのものを測る。8 本は `js/ohm-rings.js` を **vm で評価して**問う——順序も向きもばらばらな member の
way が 1 本のリングに閉じるか／内側のリングが**穴**になり第2の多角形にならないか／`outer` / `inner`
以外の role が面に入らないか／**面積の下限がビルドのものであってクリックのものではない**こと
（既定 0。クリックでは、その小片こそが押された単位かもしれない）／**クリック経路が 1 頂点も
間引かない**こと／DOM もネットワークも時計も触らない純関数であること／**ビルドが自分用の組み立て器を
持たずこの 1 本を評価している**こと／ジオメトリのキャッシュ鍵が**バッチの位置ではなく relation id**
であること。残り 5 本は出荷したバイトと呼び出し側の契約に訊く——束の**全行が relation id を持つ**か／
**日付を持たない記録も記録である**（安房国・壱岐国が束の中にいる）か／クリックが**名前ではなく id で**
上流に訊くか／**粗い形を先に渡し、鋭い形が届いたら渡し直す**か／その差し替えが**同じ source の
置き換えであって第2のレイヤーではない**か。

### `npm run check:histadmin` — 83.29 MB の行政区分に、初めて門を付ける (#R680)

`scripts/build-hist-admin1.mjs --check` は `data/hist-admin1.js`（41.46 MB・第1級 4,836 単位）と
`data/hist-admin2.js`（40.66 MB・第2級 22,691 単位）の不変条件を測る。**この 2 本は #R680 まで
`--check` を持たず、`package.json` にも `ci.yml` にも該当ステップが無かった。** 歴史的な束は 5 本あり、
残り 3 本（`hist-borders` / `hist-eras` / `hist-kuni`）と `border-coast` にはそれぞれ門がある——
この 2 本はそれらの門が書かれた**あとに**生まれ、そのまま与えられなかっただけである。地図は線・ラベル・
クリックの答え・被覆の件数をここから作るので、壊れても静かに古くなっても、誰にも何も言われなかった。

⚠ **この門も再導出しない。** ビルドは OHM の `admin_level` 3–6 の抽出そのもの（28,211 relation・
再開した 1 回の実測で Overpass 3.4 GB）を消費するので CI に置けない。`check:histborders` /
`check:histeras` と**同じ判断・同じ理由**で、測るのは**コミットされたバイト**である:

- **各ファイルが、自分のファイル名が示す global だけを名乗ること。** ⚠ これは実際に起きた事故で、
  #R604 が `--global` を渡し忘れて `data/hist-admin2.js` が `window.__HISTADM1=` を名乗り、
  **読み込んだ瞬間に第1級の記録を第2級で置き換えた**（同梱データの、自分についての主張が全部正しく
  名前だけ間違ったファイル）。`tests/history-admin-tiers-checks.test.mjs #R604 ⑦` が出荷物の側から見ているが、**名前を選ぶのは
  build なので、build の門もこれを見る。**
- `v` / `src`（上流名と **CC0**）／`built`（ISO 日付）／`since`／`tolerance` が名乗りどおりであること
- **名前が示す層だけを持つこと**——`hist-admin<N>.js` は `admin_level` 2N+1 と 2N+2。ファイルが
  `levels` として**宣言している**層と、名前が**要求する**層は 1 つの事実なので、突き合わせる
- 全リングが 4 点以上（閉じたリング）・**閉じる**・地球上にある（|lat|≤90, |lon|≤180）こと
- ring index がすべてプールの中で解決し、かつ**プールのどのリングも、どこかの単位から参照されている**こと
  （参照されないリングは、誰も描かないのに配られているバイトである）
- span が `start <= end`（両端を含む・`data/cshapes.js` と同じ規約）で、`since` より前に終わらないこと
- 月・日が暦の中にあること／名前の言語キーが build の読む 9 つの中にあること／
  名前に **U+FFFD が 1 つも無い**こと（`check:histeras` と同じ理由——描画は成功するので他に気づく者がいない）
- 全単位が**一意の OHM relation id** を持つこと。列 10 はクリックの精度そのもので（#R669: 伊豆国は
  束で 29 頂点・上流で 2,800 頂点）、**2 件が同じ id を持てば、タップは別の形へ送られる**
- ⚠ **どの世紀にも在force の単位があること。** `check:histborders` が 36 年の窓を 1 年ずつ測るのと
  同じ問いを、暦全体が相手なので世紀の単位で訊く。**件数の下限は置かない**——世紀ごとに何単位あるかは
  上流の事情で、OHM が育つたびに動く（実測 2026-09-15、第1級は 1 年 22・1500 年 399・1900 年 643、
  第2級は 1 年 0・1900 年 4,158。⚠ 1 年の第1級が 73 から落ちたのは上流が痩せたからではない——
  紀元前 200 年から描かれていた行が下の `check:histfidelity` で出荷から外れた分である）。**「その世紀に描くものがある」だけがこの束自身の事実**である。

- ⚠⚠ **(#R695) 読者がその単位を読めること**——2 つあり、どちらも言語名を並べない。
  - **出荷している言語の被覆に天井を置く**（`UNREADABLE_MAX_PCT`、いまは 35.2%＝27,528 単位中
    9,684 件が日本語名を持たない）。⚠ **件数ではなく割合**なので上流が育っても嘘にならず、
    `NAMELESS_MAX` や `scripts/test-budget.mjs` と同じく**下向きにしか動かない**。
    既存の `NAMELESS_MAX`（どの言語の名前も持たない単位の上限＝3）とは別の問いである——
    ポーランド語の `name` を持つ単位は「名前がある」が「読者には読めない」。
  - **ビルドが埋めない言語が、埋める言語より被覆で勝ってはならない**（件数を焼き込まない性質）。
    勝っているなら、そのバイトに対して名前の段が走っていない＝束が古い。
  ⚠ どの言語を出荷するかは `scripts/histnames/langs.mjs`、どの欄にしまうかは `js/lang-registry.js`
  で、門はその 2 つを読む（`scripts/histadmin/langs.mjs` が突き合わせる）。9 言語に戻しても
  門の側は 1 文字も変わらない。

⚠ **層の一覧は書かず、`data/` から見つける。** `data/hist-admin<N>.js` という綴りが層と global の
両方を決めるので、門は**ディレクトリを読む**。手で 2 本並べた一覧は、第3層が足された日に黙って
それを飛ばす（`.agents/rules/no-ad-hoc-hardcoding.md` §2 の 4）。

**この門が持たない 2 つの join**（同じ事実を 2 か所に置かないため、正本を明示する）:

- `data/hist-kuni.js` が、この束の既に持つ単位を名乗らないこと（＝二重に描かない）。**正本は
  `npm run check:kuni`**——判断が行われる導出側で測っている。ここでは繰り返さない。
- 各リングの「国境／海岸線の写し」の印。**正本は `npm run check:bordercoast`** で、同梱の海岸線に
  照らして**全リングを再導出**する。ここに残したのはそれが安く言えない O(1) の半分だけ——
  `data/border-coast.js` が**この本数のリングに対して**作られていること。印はリング番号で引くので、
  束だけを焼き直すと印は黙って別のポリゴンの説明になる。

⚠ **残る危険を、含みではなく明示で**: **上流から乖離した束でも通る。** 乖離を捕まえられるのは
再取得だけで、再取得には CI が持てない量のネットワークが要る（`check:histborders` と同じ形の残余で、
`check:bordercoast` / `check:wars` のように再導出できる門とはここが違う）。そして「形は正しく、
場所が違う」区分は、この門にも `tests/history-admin-coverage-gate-checks.test.mjs` (#R680) にも見えない（#R146）。
もう 1 つ、**名前の無い単位が 3 件ある**（OHM relation 2698257・2735085・2735454）。これは天井として
扱っている——`NAMELESS_MAX = 3`・**下向きにしか動かない**（`scripts/test-budget.mjs` と同じ作法）。
3 件の id を門に書けば `.agents/rules/no-ad-hoc-hardcoding.md` が禁じる事例ごとの記述になり、
何も測らなければ次の再ビルドが 400 件出荷しても緑になる（#R669 の形）。
### `npm run check:borderdetail` — リポジトリ最大の出荷面に、名前のある門を付ける (#R716)

`scripts/build-border-detail.mjs --check` は `data/border-detail/`（**リポジトリ最大の出荷面**。件数・バイト数・sha256 の正本は `data-assets.json`——この束は git の外にある（下の「git の外にあるデータ」）。
拡大したときに `hist-borders`・`hist-admin1`・`hist-admin2`、および出版元の調査記録
（`hist-admin-surveys`・CC BY-NC-SA の `hist-admin-surveys-nc`）の代わりに実際に描かれる
精密な輪郭）を測る。調査記録については、その記録自身の索引（`index-<記録>.json`）が許容幅 0・
出版元・記録のライセンスを述べること、各断片がその記録のライセンスだけを述べること（非営利の形状が
開いた断片に混ざらない）も測る。

⚠ **この束は「無防備だった」のではない。** #R711 以降
`tests/history-boundary-precision-checks.test.mjs` (#R711) が `check()` を**関数として import して走らせていた**ので、
`npm test` は 409 MB を読んでいた。欠けていたのは**宣言された `check:*`** であり、それは体裁の問題ではない——
**呼ばれていない門を探す 3 規則（`gate-callers`・`gate-lists`・`ci-gates`）はどれも
package.json が宣言した `check:*` を母集合にする**ので、**自分の `--check` を自分だけで持っている
生成器は、それを探すために書かれた規則から見えない**（記憶の `intmap-gate-universe-is-declared-gates` と同じ形）。
結果として §実行戦略 の門の表にも `intmap-verifier` の表にも載らず、CI が落ちても
**その名前を叫ぶステップが無かった**。

⚠ **全体の通しは「足した」のではなく「移した」。** 409 MB を読むのに**実測 41 秒**かかるので、
r711 の検査には**拒否の事例**（index だけ・古い資産・CRLF チェックアウト）を残し、全件の通しは
この門が持つ。**同じ 41 秒を 2 回払わない。**

測ること: 精密度と海岸の出所がビルダと一致すること／**精密化した各記録が、元の粗い輪郭と
指紋一致する**こと（← **修正済みの輪郭の上に古い断片が描かれる**のが、この門が捕まえる故障）／
chunk 名が**中身の SHA-256** であること／1 chunk が 512 KiB を超えないこと／断片の座標が
index の約束する bbox に収まること／各 source relation が**その形を持つ記録**に属すること／
統計がファイル自身から再導出できること／**孤立した資産が 1 つも無い**こと。

⚠ **残る危険を、含みではなく明示で**: **再導出はしない**。上流は 3.4 GB の Overpass 応答で、
CI が持てる量ではない（`check:histborders`・`check:histadmin` と同じ形の残余）。したがって
**「同梱バイトは整合しているが、上流の形から離れた」はこの門を通る**。そちらを測るのは
`--check-source`（キャッシュを持つ機械だけ）で、門の条件にはしていない。

### git の外にあるデータ — 目録が正本で、無いものは赤く名指される (data-outside-git)

`data/border-detail/` と `data/hist-eras.js` は **git で追跡していない**。ルートの
**`data-assets.json`（追跡対象）**が各集合の**パス・中身の sha256・それを運ぶ GitHub Release の asset**
（tag は `data-<集合>-<sha12>`）を持ち、それが「どのバイトを意図しているか」の唯一の正本である。
sha256 の定義（単一ファイルはバイト列、ディレクトリは相対パスと各ファイルの sha256 の行）は
`scripts/data-assets.mjs` の冒頭にある。件数とバイト数も目録が持つ——**文書に書き写さない**。

| コマンド | すること |
|---|---|
| `npm run data:pull` | 足りない集合を Release から取り、asset の sha256 と中身の sha256 を**両方**照合し、チェックアウトの外の共有ストア（`INTMAP_DATA_STORE`、既定 `%LOCALAPPDATA%\intmap-data`・`~/.cache/intmap-data`）に置いて `data/` へリンクする（ディレクトリは junction／symlink、単一ファイルはコピー）。同じ sha は取り直さない。**置けない集合があれば名前と理由を出して exit 1**。目録と違う実体があれば上書きを拒み、`-- --force` で置き換える |
| `node scripts/data-assets.mjs verify` | 置かれているものが目録の中身か（`npm test` の最初の段） |
| `node scripts/data-assets.mjs materialize <集合>` | リンクを書き込めるコピーに替える。**再生成の前に必ず**（ストアは読み取り専用で、リンク越しの書き込みは EPERM で止まる。`build-border-detail.mjs` はリンクを見つけたら自分で拒む） |
| `npm run data:publish <集合>` | 再生成した集合を決定的に固め（ustar＋gzip・mtime 0・整列）、Release を作り、**公開 URL から読み戻して一致を確かめてから**目録を書き換える。目録を commit する |

**門が赤くなる場所**（「データが無いのに緑」を作らない）:

- `npm test` の checks 半分の**最初の段**が `data-assets.mjs verify`——無い・違うを名指して止まる。
- `npm run test:checks` はデータが無ければ**全ファイルが通っても赤**（前後に `npm run data:pull` と言う）。
- `check:borderdetail`・`check:histeras`（と `--check-upstream`）・`tests/helpers/hist-eras.mjs`・
  `check:docs` の hist-eras の読み手は、ENOENT の代わりに**集合の名前と `npm run data:pull`** を言う。
- `check:assets` は目録の各集合が **`dist/` に目録どおりのバイトとして**在ることを要求する（無い・違う・
  **リンクのまま**は赤。`vite.config.js` の静的コピーは `dereference` でリンクを実体にする）。

**CI**: データを読むジョブ（gates・checks・upstream・browser／deep の共有 action・deploy の build）は
`.github/actions/data-assets` を**ビルドと検査の前に**使う。キャッシュの key は `data-assets.json` の
hash なので、集合が変わらない commit はネットワークに触れない。`rollback.yml` は**対象コミットの**目録と
スクリプトで取り、目録を持たない古いコミットはデータを git に持っているので取らない。
`scripts/doc-facts.mjs` の `ci-gates` 規則は、ci.yml が `uses:` する**ローカルの composite action の
中の段**も「CI が届く」に数える（`data-assets.mjs` はそこからしか呼ばれない）。

**ローカル**: `node scripts/worktree.mjs new` が新しい worktree で `data:pull` を走らせ、`done` は削除の前に
リンクを外す（再帰削除が junction 越しにストアへ届かないように）。`npm run master:sync` は原本を早送りした
あと原本に `data:pull` を走らせ、置けなければ成功を報告しない。USB は `scripts/backup-usb.ps1` が
`data-assets.mjs list`（検証つき）の一覧を追跡ファイルに足してミラーし、原本にデータが無ければ
**ミラーせずに失敗する**（`docs/AGENT-SETUP.md` §10）。

⚠ **残余**: `npm run dev`（Vite の開発サーバ）がリンク先のファイルを配るかは確かめていない
（プレビューと試験は `dist/` を配る `scripts/serve.mjs` で、そちらは実体のコピー）。
回帰検査は `tests/data-outside-git-checks.test.mjs`。

### `npm run check:datagov` — 一般規則が註としてしか存在しなかった (#729)

`scripts/data-governance.mjs --check`（オフライン・`npm test` と CI の両方が呼ぶ）は、
上の主題別の門が**それぞれ 1 束について**測っていることを、**全部の束について**測る。

⚠⚠⚠ **この門の前、その一般規則は文章としてしか存在しなかった。** `scripts/build-cshapes.mjs` が
「every shipped data bundle's `src` names its licence — is `scripts/doc-facts.mjs`'s `bundle-licence`,
whose universe is discovered from data/」と述べていたが、実測で **`bundle-licen` という綴りは
追跡ファイル全体でその 1 文にしか無く**、`doc-facts.mjs` にその rule は無かった。
**一般規則の唯一の記述が、書かれなかった実装への指差しだった。**

**母集合は発見する**（`node scripts/data-governance.mjs --check` が毎回この行を印字する——数は
そこで読む）: `data/` の論理データセット、`data/` へ書き込むか `GOVERNANCE` で `data/…` を名指す
script、読者向けの出典行。

測るのは 6 つと、2026-09-30 に足した 2 つ（`refresh-safe`・`probe-declared`）:

- **`gov-declared`** — `data/` へ書く script は `export const GOVERNANCE` で出自を**値として**述べる。
  ⚠ **script を import しない**（多くは top-level で走る）——ソースから静的に取り出す。
  ⚠ **「読めなかった」と「述べていない」を分ける**（前者は門についての観測、後者は世界についての観測）。
- **`bundle-licence`** — ⚠ **註が約束していた規則そのもの。** `attribution: true`（帰属表示が
  再配布の条件）の宣言は、`paidBy` が `js/reference-data.js` の `DATA_SOURCES` に**実在する行の `n` と
  完全一致**しなければならない。⚠ **説明ではなく値で照合する**。実測 **15 件が条件つきで、14 件が
  実在する行に払われている**。
- **`freshness-stated`** — ⚠⚠⚠ **拒むのは沈黙であって古さではない。** 鮮度は「束のバイトが最後に
  書かれた日 × その束に宣言された周期」（`freshnessOf`）。**周期がどこからも述べられていない束**・
  **根拠（`cadenceBasis`）の無い周期**・**語彙が解釈できない周期**・**2 つの script が宣言する束**は
  落第（台帳での免除は無い）、**述べた周期より古いのは note**、日付が測れない（shallow clone）のも
  note。著者の無い閾値でデータを拒むと、誤検出が正しいデータを消す（`.agents/rules/no-ad-hoc-hardcoding.md` §4）。
  実測（2026-09-30）: この規則の前は fresh 1 / unknown 129、後は unknown 0。
- **`refresh-safe`** — `autoRefresh` を述べる builder（`scripts/data-refresh.mjs` が無人で走らせる）は、
  `update-failure` に名指されず、周期が `static` でないこと。
- **`update-failure`** — 上流の応答を確かめずに束へ流れる経路があるか。⚠ **7 本の名前を門に
  書かない**（それが場当たりの一覧）——事実を測り、静的解析で**確実に言えないものは note にして
  file:line で根拠を出す**。#729 時点の実測 **3 件が確実・2 件が疑い**。2026-09-30 に確実な 3 件
  （deep-sky・small-bodies・spacecraft）と疑いの 1 件（`probe-gibs-range.mjs`）を
  `scripts/lib/upstream.mjs` の `fetchChecked` で直し、残る疑い 1 件（`build-maddison.mjs:112`）は
  委託ファイルの読み取り失敗を `fail()`（`process.exit`）で終える catch で、上流の応答ではない（誤検出）。
- **`probe-declared`** — `scripts/outbound-hosts.json` の、ブラウザが要求する行はどれも代表の
  `probe` を持つ（または持てない理由）。訊くのは毎晩の `scripts/upstream-liveness.mjs`
  （`docs/MONITORING.md` §1e）。
- **`stored-disclosed`**（wave4-security）— ブラウザのコードが読者のブラウザに書く全ての名前（キー・データベース・キャッシュ）が
  `scripts/device-storage-words.json` に種類と en/jp の語を持ち、書き込みの消えた行・読めない名前・Cookie の設定が無く、
  `data/device-storage-ledger.json` がその導出と一致する。規則は `scripts/device-storage-ledger.mjs`（`docs/DATA-GOVERNANCE.md` §4.8）。
- **`facets-accounted`** — 19 欄が主題ごとに `stated` / `undeclared(why)` / `notApplicable(why)` の
  **どれか 1 つ**に入る。⚠ **鍵が無いのはこの 3 つのどれでもない。**
- **`ledger-shrinks`** — 既存の違反は `data/governance-ledger.json` にあり、**counts は下向きにしか
  動かない**。台帳に無い新しい違反も、直したのに縮めていない台帳も落第。
  ⚠ **台帳は免責ではない**——載っている 1 行は読者に対する未払いである。

⚠ **残る危険を、含みではなく明示で**: 束のバイトへの `gov` 書き込みは**次のリビルドが運ぶ**。
#729 は宣言を builder 側に置いた（165 MB を再取得せずに正本を作るため）ので、
**束のバイトと builder の宣言が食い違いうる期間がある**。門は両方を別の主題として読む。
正本は [`DATA-GOVERNANCE.md`](DATA-GOVERNANCE.md)。

### `tests/upstream-liveness-checks.test.mjs` — 上流の死活と同梱データの鮮度を、ネットワーク無しで評価する

- ① `scripts/lib/upstream.mjs` の `classify()`: alive / refused / dead / unobserved。⚠ runner がどこにも
  届かなかった応答の欠如は `unobserved` で、`dead` ではない。
- ② `fetchChecked()`: 非 2xx・空の本文・JSON でない本文・スキーマ違反を拒み、再試行するのは
  `dead` と 429 だけ（404 は 1 回しか訊かない）。
- ③ `measureAll()` を偽の fetch で: 失敗したホストだけを後で・倍の時間でもう一度訊く／runner が
  どこにも届かなければ全部 `unobserved`。
- ④ `transitions()`: 赤になるのは、up だったホストが `CONFIRM_RUNS` 回続けて down になった回だけ
  （1 回の障害につき 1 回）。ずっと死んでいるホストは赤にしない。`unobserved` は連続を伸ばしも切りもしない。
- ⑤ `declared()`: probe の欠落・別ホストへの probe・理由の無い非 2xx 期待・link 行の probe を拒む。
  実際の台帳は問題 0。
- ⑥ **ビルダーを実際に走らせる**（子プロセス・`--import` で大域 `fetch` を偽物に差し替え）: SIMBAD が
  200 で XML、SBDB が行の無い一括検索、Horizons が 403、GIBS が 403——どれも**書かずに非 0**。
- ⑦ `freshnessOf()` を合成の束と宣言で: 周期なし・根拠なし・`P1W`・二重宣言をそれぞれの名前で拒む。
  ⑦b は実リポジトリで `--rule=freshness-stated` が緑であること。
- ⑧ `scripts/data-refresh.mjs` の名簿は宣言（`autoRefresh`）から発見し、「期限」は宣言された周期
  （`aging` / `stale`、日付が読めなければ期限扱い）。実リポジトリで `--rule=refresh-safe` が緑。

段 0 で走らせる: `node --test tests/upstream-liveness-checks.test.mjs`。
ネットワークを使う実測は `node scripts/upstream-liveness.mjs`（毎晩の workflow が走らせる。
読み方は [`MONITORING.md`](MONITORING.md) §1e）。

### `tests/data-governance.spec.js` — 読者に届く行は、二度言わず、一度も隠さない

派生した出典の文が、**その同じ文が既に述べたライセンスを繰り返さない**こと。
⚠ **測るのは述語ではなく描かれたページ**（一緒に作られた読み手は反証にならない）。
⚠ **主題は派生した文であって、項目全体ではない**——実測で 9 項目が「行の名前」と「説明文」の
2 か所で同じライセンスを述べているが、それは**この回が書いていない散文**であり、検査を通すために
読者に見える文を書き換えるのは依頼の外（`AGENTS.md` §3-2）。
2 つ目の検査は逆向きを見る: 「CC BY」は「CC BY-NC-SA」の接頭辞なので、**部分一致で抑止すると
行が持つ条件が、より厳しい別のライセンスに飲み込まれる**。⚠ **隠すほうが繰り返すより悪い**
——それは #R689 が実際に出荷した失敗である。

### `npm run check:histplaces` — 選択規則を測ることと、出荷したバイトを測ることは別 (#R716)

`scripts/build-hist-places.mjs --check` は `data/hist-places.json`（**10,287 地点・18,276 件の
年代付き名称記録**。Pleiades・CC BY 3.0。**現代名を持たない**歴史地名）を、同梱の
`scripts/histplaces/pleiades-record.json` から**再コンパイルして byte 単位で照合**する。

⚠ **隣の `data/hist-cities.json` には #R427 から門があり、こちらには 1 つも無かった。**
`tests/r709-*` と `tests/r712-*` がビルダの `compile()` / `selectRecords()` を import して
**fixture の上で選択規則を**試していたが、それは**出荷しているバイトについては何も言わない**。
そのすきまで実際に起きていたのが、`docs/FILES.md` が 6,032 地点のファイルを説明し続けていたことである
（同じ事実を述べる Architecture.md ・ PRODUCT.md は 6,698 だった——**2 つの文書が違う答えを持っていた**）。
今は `scripts/doc-facts.mjs` の `hist-places` 規則がその主張を実体から照合する。

オフライン・**実測 0.14 秒**。⚠ 残余: 上流の Pleiades ダンプ自体は再取得しないので、
**「同梱記録と束は一致するが、上流はそのあと更新された」はこの門を通る**（`asOf` がその日付を名乗る）。

`scripts/build-hist-urban.mjs --check`（`check:histurban`）は `data/hist-urban.json`（歴史上の都市人口・Reba ほか 2016・
CC BY 4.0）を、同梱の固定記録 `scripts/histurban/reba-record.json`（3 つの CSV の空でないセルを文字列のまま・md5 と
sha256 を固定）から**ネットワーク無しで**導き直し、バイト単位で照合する。表示窓・表をまたぐ同一性・Pleiades / 歴史都市名への
結び付きも同じ導出に入るので、規則の変更は必ずこの門を通る。数値の主張は `tests/hist-urban-population-checks.test.mjs` が測る
——全数値が出典のセルそのもの・補間なし・窓の外では描かない・確からしさの保持・座標＋名前の同一性・結び付きが相互最近傍。
地図の層は `tests/hist-urban-population.spec.js`、Atlas は `tests/hist-urban-population-atlas-checks.test.mjs`。

### `npm run check:kuni` — 上流が黙っている区分を、出荷したバイトの側から測る (#R669)

`scripts/build-hist-kuni.mjs --check` は `data/hist-kuni.js`（IntMap が CC0 の出典から自分で導いた
日本の令制国 16 国。由来は docs/MAP-LAYERS.md §7.7）の不変条件を測る: **relation id が null**であること
（＝上流のタイルが運びようがない単位だからこの束にいる。id を持つなら OHM 側で描かれるべきものが
二重に出る）／`src` がライセンスを名乗ること／**9 言語の名前**が載っていること／リングが**閉じる**こと／
リング番号がプールで解決すること／**`data/hist-admin1.js` と 1 単位も重ならない**こと／
**1 単位が 100 頂点以上**あること——`data/hist-admin1.js` は伊豆国を 29 頂点で描くので、100 を切る
単位はベクタライザが形を落とした証拠である。

⚠ **残余を、隠さずここに書く。** 範囲の出どころである 663 枚の z10 ラスタは **130 MB** あり、
**リポジトリに無い**。だから `--check` は**ラスタからの再導出を要求しない**——要求すれば
「最後にビルドした機械でだけ緑」＝門が無いのと同じになる（`check:histborders` と同じ形の残余で、
`check:bordercoast` / `check:wars` のように再導出できる門とはここが違う）。上流がディスクにある機械では
再導出まで走り、**どちらが走ったかをコマンド自身が印字する**ので、読み手は自分が得た保証を見分けられる。
そのため「出荷したバイトは整合しているが、上流のラスタから離れた」は**この門を通る**。
名前の側の残余も同じ形である: 名前は Wikidata の座標が領域に落ちたかで付くので、
**上流の座標が動けば名前も動きうる**。

### `npm run check:histfill` — 「遡らせてよい区間」を出荷バイトの側から測る (#R719)

`scripts/build-hist-admin-fill.mjs --check` は `data/hist-admin-fill.js` の不変条件を測る:
`src` が **Natural Earth（public domain）と Wikidata（CC0）の両方**を名乗ること／`v`・`built`・
`tolerance` が形を満たすこと／リングが**閉じ・地球上にあり・1本残らず参照される**こと／
列が 10 で span が順序どおり・月日が実在すること／**全行に英語名がある**こと／そして
**「1つの国は丸ごと読者に見えるか、1件も見えないか」**——これは同梱の `data/admin1-world.json.gz` から
**再導出して**照合する（利用者の指摘「ある国家でも、一部にあっても全体にはなかったりする」を
規則にしたものなので、門が破れることを確かめられなければ意味がない。`tests/history-admin-coverage-gate-checks.test.mjs #R719 ⑤`
が実際に 1 単位を落として赤くなることを測る）。⚠ **識別子は ISO 3166-2 とは限らない**——ISO を持たない
Natural Earth の単位は出典自身の代替コード（末尾が `~`）で数え、識別子を 1 つも持たない単位を含む国は
束に入っていてはならない。

⚠ **完全性は「この束が描くか」ではなく「読者が見るか」で測るので、門は `deferred` を検証する。**
束は、上流（`data/hist-admin{1,2,3}.js`）に委ねたので自分は出さない単位を `deferred` という欄で申告し、
完全性の再導出はその申告を**見えている側**に数える。⚠ **申告は列挙では検証しない**——`--check` は
申告された各単位の**内部点**を取り、それが本当に上流の束の行の中に落ちるかを**幾何で**確かめる。
落ちなければ落第（そうでなければ、申告は「出さない理由」を自分で書けることになる）。

⚠ **残余を、隠さずここに書く。** ① 発足日は **Wikidata に問い合わせないと再導出できない**ので、
`--check` は「この行の開始日が本当に P571 か」を確かめない（`check:histborders`・`check:histadmin`・
`check:kuni` と同じ形の残余）。上流が日付を述べない単位が**同じ国の単位が述べる最も遅い発足日**を
継いでいること、国の床がその同じ日付であることも、同じ理由で `--check` からは再導出できない
（⚠ 床は**現在の国家の成立日ではない**——それだと 19 世紀を埋める記録が 19 世紀を全部禁じる）。② 地理の条件（その年その土地が1つの政体の中にあったか）は
**読者が見る国境の合成（`data/cshapes.js`・`data/hist-borders.js`・`data/hist-clio.js`・`data/hist-eras-rest.js`）を
読み直す**必要があり、`--check` はそれもしない。その合成を読んでいること自体は
`tests/hist-coverage-depth-checks.test.mjs` ⑩ が `eraIndex` を評価して測る。⑤ どの政体も覆わない土地の単位は
束の `unplaced` 欄に載るが、`--check` はその申告を `deferred` のように幾何で検証していない。③ **輪郭は今日のもの**である
——「その年に存在した単位」であることは上流が述べているが、「その年もこの形だった」とは誰も
述べていない。だから線は導出線として描かれ、レイヤー行の説明がそう言う（`docs/MAP-LAYERS.md` §7.7）。

### `npm run check:histsurveys` — 出版元が述べた日付と、出版元のライセンスを出荷バイトの側から測る

`scripts/build-hist-admin-surveys.mjs --check` は、`js/border-coast.js` の `HIST_ADMIN_GAPS` が `derived: false` とする記録
（`data/hist-admin-surveys.js` と `data/hist-admin-surveys-nc.js`）を 1 本ずつ測る: `v`・`built`・`levels` が形を
満たすこと／非営利の記録はファイル自身が `licence` を述べること／**各出版元の `nonCommercial` がその記録の
`nonCommercial` と一致する**こと（非営利の出版元を開いた記録に混ぜない）／各出版元がライセンス・ライセンスの URL・
それを読んだ場所・引用文を述べ、`src` がその出版元を名乗り、出典ページ（`js/reference-data.js`）に同じ URL の行が
あること／リングが閉じて 1 本残らず参照されること／列が 13 で、名前があり、出版元が `sources` に宣言され、
span が順序どおりであること／そして**どの行も出版元が述べた日に始まる**こと——年しか述べない出版元の行は
その年の 1 月 1 日に、月まで述べる行はその月の 1 日に始まり、それ以外の日は作られた日である（導出した端は
`derived` とその根拠を持つ）。

`tests/hist-coverage-depth-checks.test.mjs` は同じ記録をページと同じ読み方で読み、⑴ 継ぎ足す記録の一覧が
`js/border-coast.js` の `HIST_ADMIN_GAPS` の 1 か所にあり、描く `js/time-admin1.js` と測る `scripts/hist-fidelity.mjs` がそれを読むこと、
⑵ レイヤーの注記（`note()` を評価）が IntMap の導出と出版元の記録を別に数えること、⑶ 出版元の日付が継ぎ足しから
ポップアップまで届き、導出した端がその根拠とともに出ること、⑷ 出荷した束で、各出版元が自分の `SOURCE` の
ライセンスが許す記録にだけ入り、行を出した出版元だけが帰属表示に載ること・どの行も出版元が述べた日に始まるか
根拠つきで導出であること・穴埋めが `unplaced` 欄を持ちロシア・グリーンランド・オーストラリアを 2020-07-01 に
答えること・穴埋めの `eraIndex`（評価する）が合成の束を読むこと・一覧の記録が survey のビルダーの統治する
ファイルとちょうど一致することを測る。束が無い木では理由を述べて飛ばす。

`tests/hist-colonial-units-checks.test.mjs` は、時点ごとに史実審査を要する出版元（Müller-Crepon の植民地アフリカ）と
復元の国境の辺の導出を測る: ⑴ 審査表 `scripts/histsurveys/mullercrepon-review.json` の各時点が階層・理由を述べ、描く
時点は出典と順序の正しい期間を持つ ⑵ その記録は非営利側の束にだけ入る ⑶ 出荷した行はどれも審査が描くとした時点の
もので、審査が除いた単位を含まず、審査の期間の内側にあり、図の年だけの行は終わりが導出であることを述べる
⑷ 範囲指定でアーカイブの中の 1 ファイルを名前で見つける読み手 ⑸ 復元の `clipTo`／`edge`——国外との線は国境の典拠の
線になり、部品の国外へのはみ出しは切られ、部品が持たない島は足され、`keep` の隣国へは部品の線が残る ⑹ 宣言の
誤り（`clipTo` 無し・他国の地物・同時に 2 区間が同じ地物を取る）を `edgeProblems` が拒む。

⚠ **残余を、隠さずここに書く。** ① 出版元ごとの取得が要るので `--check` は**再生成しない**——「その行が本当に
出版元の記録にあるか」は確かめない。② OpenHistoricalMap と先の出版元に譲ったかは、`data/hist-admin1.js` との
重なりを測り直さないと分からず、`--check` はしない（二重主張の件数は `npm run check:histfidelity` が測る）。
③ 出版元の測量が史実として正しいかは測れない（`.agents/rules/historical-verification.md`）。

### `npm run check:histrecon` — IntMap が復元した区分の調書と、出荷した行が調書の内にあること

`scripts/build-hist-admin-recon.mjs --check` は、調書（`scripts/histrecon/dossiers/*.json`）を 1 本ずつ
`scripts/histrecon/dossier-check.mjs` に通す: ③ **各時点で各部品がちょうど 1 つの区分に属す**（「国外」
`atomsOutside` と「未解決」`unresolved` は期間と部品を名指しした場合だけ受け付け、未解決は何を調べたかを要求する）／
② 史料が述べる区分数と描く区分数が一致する（未解決の区分は報告して隠さない）／④ 全ての期間が URL と「何を述べるか」
を持つ出典を持つ／期間が重ならず、日付が書かれた精度と一致し、部品が部品の集合に実在する。同じ政体の 2 本の調書が
同じ部品を扱えば落ちる——同じ土地・同じ日を 2 本が描けば（同じ部品集合なら部品で、違う集合なら今日の国で）落ちる。部品の一覧は
`scripts/histrecon/atoms/catalogue-lock.json` だけから読む（**門は部品を取りに行かない**——geoBoundaries は国ごとに数百 MB。一覧に無い集合・国を
調書が名指せば「組み立て器を走らせよ」と落ちる。門は全部ネットワークを拒まれて走る——上の「Every declared gate runs with the network refused」）。そのうえで出荷した `data/hist-admin-recon.js` の**どの行も、その調書が述べる期間の内にある**
ことを照合する。`tests/hist-reconstruction-checks.test.mjs` は、通る調書を 1 か所ずつ壊して（隙間・二重の所属・
史料と違う区分数・出典なし・期間の重なり・存在しない部品・精度の偽り）**全部が赤になる**ことと、穴埋め記録が復元に譲り、
復元が自分の前回の出力に譲らないことを測る。
`tests/hist-recon-expand-checks.test.mjs` は、今日の国境をまたぐ単位（`atomCountries`）・同じ土地の二重の答え・geoBoundaries の版の固定とライセンスの値・
継承条項つきの部品の申告・和集合の失敗時の段階（2 つずつ → @turf/union → 格子）・走査線で作る標本点が穴埋め記録の標本点と一点も違わないこと・
調べたが決まらない土地に穴埋め記録が譲り、それが無ければ組み立てが止まることを、それぞれ拒むべき例と通すべき例で測る。

⚠ 残余: ① 部品の取得と多角形の和が要るので `--check` は**再生成しない**（検査 3・4 の結果は組み立て時の報告にだけ出る）。
② 出典が本当にそう述べているか・史実として正しいかは機械には測れない——調書は研究の結果で、門は形式と整合だけを測る
（`.agents/rules/historical-verification.md`。方法の正本は `docs/HIST-RECONSTRUCTION.md`）。

### The September 2026 security audit — `tests/r801-*-checks.test.mjs` (#R801)

Seven files, one per subject, all `node --test`; what each measures is measured by **running** the
code where that is possible (a stubbed `fetch`, a real `DecompressionStream`, the real capability
table), and by reading it only where the fact is a spelling.

- **`tests/backend-edge-hardening-checks.test.mjs` (#R801)** — `_shared/relay-guard.js` evaluated: `fetchBounded`
  times out on a body that arrives after the headers, cuts a streamed body at the byte ceiling, and
  refuses a redirected POST; `followRedirects` follows same-origin https hops, refuses a different
  host / scheme / port and a loop past `MAX_REDIRECTS`, and hands the hop to the caller's
  `allowRedirect`. ai-proxy: `settle()` runs immediately before the success return, `refund()` returns
  early for a call that did not charge, the body goes through `readCapped`; it caps the provider answer through the shared door's one
  number (the area-monitor runner it was once checked beside is removed); no Edge Function carries the Gemini key in a query string; the
  ledger migration refunds with one `DELETE … RETURNING` guarded by `succeeded`; and ⑦ reads
  `node_modules/cesium` for the evaluation that still requires `'unsafe-eval'` — the day it is gone
  the test demands the directive be removed.
- **`tests/geo-routing-relay-checks.test.mjs` (#R801)** — routing-relay's in-memory limiter is evaluated with
  10,000 identities at one instant and must hold `RATE_MAX_KEYS` (it used to hold all 10,000); the
  handler is run with a stubbed RPC and a stubbed upstream: the three `relay_take` calls happen
  **before** the Mapbox fetch, a refused project bucket answers `429 spend_ceiling` without calling
  Mapbox, an unreachable limiter answers `503` without calling Mapbox, `probe` and invalid requests
  never reach the RPC. The migration's `relay_take` is SECURITY DEFINER, `search_path=''`,
  service_role only.
- **`tests/atlas-attach-checks.test.mjs` (#R801)** — `ATL_FILE` evaluated with real streams: a gzip whose
  inflated size exceeds `inflatedPerEntry` is cut at the ceiling (the tap on `DecompressionStream`
  shows one chunk past it, not 256 MB); a ZIP whose central directory under-declares `usize` is
  still refused by the measured output; a cell reference of `ZZZZZZ1` does not walk a sparse array
  (19 ms where the old parser threw `Invalid array length` after 10.6 s); the equalities the
  `LIMITS` object cannot state about itself (`inflatedPerEntry = readBytes`,
  `sheetCells = textPerFile`) are held here.
- **`tests/process-database-checks.test.mjs` (#R801)** — every `[functions.*]` block in `supabase/config.toml`
  states `verify_jwt` (counted over the blocks, and the blocks over `supabase/functions/*/index.ts`);
  `db.yml` carries no `|| true` on the drift step and propagates the exit code; the database path
  list exists once, in the scope step, and no trigger filters on paths, so the job is present on
  every PR and can be a required check (#R793 landed the trigger change first, in the same shape).
- **`tests/atlas-capabilities-checks.test.mjs` (#R801)** / **`tests/atlas-console-boundary-checks.test.mjs` (#R801)** /
  **`tests/hazard-other-edge-relay-input-checks.test.mjs` (#R801)** — see their own headers: the confirm column of the
  capability table as a property (external risk and model-input reads are never `none`), the data
  boundary around observed content in the model prompt and the kernel's confirm step, and the input
  rules of the public relays (bbox range, same-host links, closed query keys, a malformed `%`).

### The October 2026 security audit — `tests/security-audit{,-ci,-db,-frontend}-checks.test.mjs` (security-audit)

Four files by subject, all `node --test`, no network; the database half is
`supabase/tests/31_security_audit_test.sql`. The model is [`SECURITY-ARCHITECTURE.md`](SECURITY-ARCHITECTURE.md).

- **`tests/security-audit-checks.test.mjs`** (Edge Functions, 13) — ① `client-error-shape.js`'s scrub answers
  exactly what the earlier patterns answered on random and edge-case text, and a 64 KiB hostile body is scrubbed
  in bounded (linear) time on every path the server runs ② `callerKey` never returns or contains the address,
  an account comes first, IPv6 is one caller per /64 and an IPv4-mapped address is its IPv4, and no function
  keys a bucket by the address ③ `radiation-feed`'s series window is rewritten from the parsed instant, so an
  injected suffix never reaches the URL ④ the five `?u=` relays ask `allowedUpstream()` and none forwards a
  port, userinfo or plain http ⑤ a reply address cannot carry `mailto:` structure and the console encodes it
  anyway ⑥ `delete-account` refuses a last sign-in older than ten minutes, a token with none and a foreign
  token ⑦ the new secret / publishable key wins over the legacy JWT, no file but `_shared/supabase-keys.js`
  names a project-key variable (discovered over `supabase/functions/`), and `delete-account` proves its admin
  credential before it removes anything.
- **`tests/security-audit-ci-checks.test.mjs`** (CI and backups, 8) — the universe is discovered (workflows and
  composite actions); every install passes `--ignore-scripts` and every checkout `persist-credentials: false`;
  `scripts/workflow-hardening.mjs` refuses violating fragments; no workflow grants Pages / OIDC at the top and
  a job that holds them runs no package manager; a bot push takes the token from its own `env:`; the backup is
  encrypted to the tracked public key with no passphrase on either side, and `backup-db.sh` →
  `restore-test.sh` is **executed** with a key pair (the wrong key and no key cannot open it).
- **`tests/security-audit-db-checks.test.mjs`** (the migration, 9) — the vote tables end with only the own-row
  SELECT policy and no `anon` read; the counters are created before the backfill; the three schedules are
  by name and call functions a migration defines; the purges are SECURITY DEFINER, `search_path ''`,
  service_role only; privacy §6 states the 730 / 14-day retention in en and jp; the community board is
  **evaluated** — signed out it names no vote table and still shows totals, signed in it asks only for the
  reader's own votes, and before the migration the totals are still the rows' count.
- **`tests/security-audit-frontend-checks.test.mjs`** (the page, 7) — the news pin and band tooltips escape a
  feed title that carries markup (evaluated), and every `setMapTooltipHTML` in `js/news-ui.js` is the shared
  builder or a fully escaped template; an imported notebook / briefing step is judged again by the registry
  and replayed stamped as outside content while this device's steps are unchanged (evaluated); `admin.html`'s
  `connect-src` names this project's Supabase host and no wildcard.

### Anonymous writes and forced refreshes — `tests/anon-write-guard-checks.test.mjs` (anon-write-guard)

Every Edge Function in it is **evaluated**, not read. ② `aviation-feed` and `ais-feed` in a fresh child per
scenario (a warm isolate): with the project-wide force allowance spent or the database silent, `?refresh=1` answers
200 with `x-intmap-forced: capped` / `unavailable` and makes **zero** upstream reads (the same as a plain request),
the allowance is asked with key `'*'` and the function's own `FORCE_*` numbers; granted, it still goes upstream;
aviation's `FORCE_BURST` / `FORCE_PERIOD_S` are read from the sweep workflow's `SLICES` and cron and compared. ③ `reader-reports` with a stubbed backend: every refusal
(method, foreign Origin, size, malformed JSON, unknown kind, rating, column ceilings, diagnostics) happens
before any fetch; an anonymous report takes both `relay_take` buckets before the insert, is keyed by the
shared HMAC and never carries the caller's address, and drops the body's `user_id` / `created_at` / `id`;
a signed-in report takes `user_id` / `email` from the Auth server's answer, and a refused token is 401 with
no token spent; the limiter fails closed. ④ `sendReport` is lifted out of `js/feedback.js` and run: it
POSTs to `reader-reports` with the session token only when signed in. ⑤ the migration drops both INSERT
policies and revokes the grant, and touches no row. The database half is
`supabase/tests/14_anon_write_guard_test.sql` (the census: no table in `public` accepts an INSERT from `anon`).

### Anonymous usage counts — `tests/anonymous-usage-counts-checks.test.mjs` + `tests/anonymous-usage-counts.spec.js` (anonymous-usage-counts)

Node, everything **evaluated**: ① the declaration (`supabase/functions/usage-count/shape.js`) drops an undeclared
metric and a dimension its rule refuses (an e-mail-shaped tag, an address literal or a local name as a referrer,
a URL, a malformed layer id), every layer id the manifest holds passes the server's rule, the browser's FEATURES
are exactly the declared feature dimensions, and `parse` reads only the three positions of each row.
② `js/usage-counts.js` installed on a fake page with a production origin: hiding the page sends one text/plain
beacon whose rows are all inside the declaration — a layer the session restore switched on (untrusted, no user
activation) is not counted, nor is a box the manifest does not hold; Do Not Track (both spellings), Global
Privacy Control, the stored «off» and a local origin each send nothing; switching off on a running page discards
what was pending. ③ the `usage-count` function with a stubbed backend: every refusal happens before any fetch;
both `relay_take` buckets are taken before the write; the database receives the declared rows with the SERVER's
ceiling and none of the caller's IP, User-Agent, bearer token, extra keys or question text; the limiter fails
closed. The spec (one boot) asks the built page what it would send — `IntMapUsage.preview()`, validated with the
same `acceptRow` — then flips Do Not Track and Global Privacy Control at run time and operates the Settings
switch, and holds that nothing is beaconed to `usage-count` from a local page. The database half is
`supabase/tests/16_usage_counts_test.sql`.

### `tests/atlas-agent-repeat-checks.test.mjs` (#R731)

3 本。本物の surface とレジストリの上で `runTurn` を走らせ、同じ呼び出しを返し続けるモデルに対してターンが
`repeated_calls` で止まり、道具は 1 回しか走らず、強制最終手が 1 回だけ訊かれ、モデル呼び出しが 4 回以下であること／
違う呼び出しを挟む手は数えず、ターンが普通に `answered` で終わること／console が空の最終文に 1 文を書く経路と
`maxRepeatSteps` の値を測る。
### `tests/geo-gis-geometry-checks.test.mjs` (#R732)

9 本。**幾何カーネル・座標変換・地図のレイヤーとの橋**が主張していることを測る（正本
[`GIS-CORE.md`](GIS-CORE.md)・骨格は `Architecture.md` §7.3e）。r729 と同じく、`js/geodesy.js` を
**ブラウザと同じように評価して**本物の `js/gis-*.js` を動かす。⚠ `boot()` は `geometry.ready()` を
**待つ**——カーネルは sweep-line を要求されてから取りに行くので、待たない検査は処理ではなく
`geometry-unavailable` を測ることになる。

- ① **宣言された処理には必ず走らせ手がある**——`ops()` が返すのは宣言そのもので、検査にも
  パネルにも 2 つ目の一覧が無いこと。
- ② **線と面のバッファは本物の Minkowski 和**——カプセル（線分の周りの帯＋両端の半円）の
  **解析解**と突き合わせる。⚠ **一度見た出力を焼き付けない**——記録した数は明日のコードが何を
  出しても通る。
- ③ **穴のある凹んだ窓で切り抜ける**——離れた答えは離れたまま返り、幅ゼロの連結線が無いこと。
- ④ **継ぎ目はほどかれる**（拒まれない）。拒まれるのは**世界を巻く環だけ**。面積は緯度経度の箱の
  解析解と突き合わせる。
- ⑤ **距離と述語は形そのものを読む**——外接矩形の中心からではないこと、および端から端までの連鎖。
- ⑥ **採番はプロジェクト読み込みと同じ名前空間を見る**——`ds-1` を復元しても次の取り込みが
  衝突しないこと。
- ⑦ **失敗した再計算は下流に印を残す**——元のレコードが戻り、`stale` が伝播し、処理が
  `input-stale` で拒むこと。
- ⑧ **再投影は本物**——変換できないファイルは名指して断ること。
- ⑨ **レイヤーの橋は形を丸ごと渡す**——地図側の窓が線と面を落とさないこと。

⚠ **#R729 ③ にあった 3 つの拒否（`buffer-needs-points` / `clip-window-not-convex` /
`clip-window-crosses-antimeridian`）はここの ② ③ ④ に**「拒否ではなく仕事」として**引き継いだ**。
拒否が実装になったときに測るのをやめると、拒否を消したラウンドが見るのをやめたラウンドになる。

### `tests/geo-gis-datasets-checks.test.mjs` (#R735)

11 本。**数値ラスター・時刻の契約・空間索引・止められる処理**が主張していることを測る（正本
[`GIS-CORE.md`](GIS-CORE.md) §1.4・§1.5・§2.6、骨格は `Architecture.md` §7.3e）。r729 / r732 と同じ
boot——本物の `js/geodesy.js` をブラウザと同じように評価し、本物の `js/gis-*.js` を動かす。

- ① **先頭ゼロのコード列は符号**——`"01100"` が `text` になり、`fields[].padded` に件数が載り、
  **filter が `"01100" == "1100"` を偽と答える**こと。`0`・`0.5`・`0e3` は数のまま。
- ② **時刻の宣言は検証される**——`time-field-missing` / `time-unreadable` /
  **`time-track-misaligned`**（位置 3 に対して時刻 2）で名前を付けて拒むこと。裸の年が**その年 1 年**に
  なること、**100 未満の年が 1900 年代へ動かない**こと（#R602）、格子に地物ごとの宣言を付けられないこと。
- ③ **GPX / gx:Track は点ごとの時刻と標高を保つ**——位置を受け入れた**同じ枝**で並行配列に積むこと
  （落とした位置の時刻を積めば以降が全部ずれる）、`coordTimes` の綴りが**1 か所**であること、
  そして **`sanitizeFeatures` が位置を `[lng, lat]` に作り直す**ことを測る——それが標高を座標の中に
  置かない理由なので、その前提が変わったら検査が落ちる。
- ④ **格子はデータセット**——`kind:'raster'`・バンドが `fields[]` に並ぶ・`describe()` に payload の扉が
  入らない・格子になっていない仕様は登録の時点で例外。そして**ラスターより前の op が全部**
  `input-kind` で拒むこと（逆向きも）。
- ⑤ **格子の算術は測った数と突き合わせる**——平均が**面積重み付き**（緯度 30° 幅の 2 行で 27% 違う
  ので、単純平均と区別がつく）・void を 0 として混ぜない・値ごとの面積が**画素の面積**・測定値の
  分類を `values-not-integer` で拒む・地点の値が「読めた／穴だった／範囲外だった」を**別の答え**として
  返す・`mask` の出力が次の入力になる・格子が違う差分は `grid-mismatch`・全球 1 画素の面積が 4πR²。
  ⚠ **一度見た出力を焼き付けない**——比較相手は緯度経度セルの閉形式である。
- ⑥ **索引は対を落とさない**——同じ run を**索引を外して**もう一度走らせ、面ごとの数（と clip の断片数）が一致すること
  （取りこぼしは「間違った答え」ではなく「少し小さい数」なので、それ以外では捕まらない）。
  子午線をまたぐ箱を**両側に本物の相手が居る形で**入れる——変異（`lonRanges` の 2 本目を捨てる）で
  実際に赤くなることを確かめてある。
- ⑦ **止められる**——`signal` が立っていれば `cancelled` を返し、**何も登録しない**こと。
  進捗が報告されること。止めなければ最後まで答えること。
- ⑧ **時間の窓は軌跡を切る**——線が 2 点に切られ、`coordTimes` と `coordEle` が**一緒に切られ**、
  出力の宣言が拒否されずに残ること。属性の時刻は選ぶ側で、日付の無い行は**落として数える**。
  `within` と `overlaps` が別の答えを出すこと。軸を宣言していないデータセットは `time-not-declared`。
  **軌跡を buffer した出力は per-position の軸を主張しない**（位置が別のものになっている）。
- ⑨ **`clear()` は採番を巻き戻さない**——プロジェクト読み込みは「空にしてから名前で復元する」ので、
  0 に戻すと次の取り込みが `ds-1` を再発行して衝突する。
- ⑩ **利用者の仕事ひとつ、端から端まで**——道路から 500 m 以内の施設を区域別に数え、レシピと系譜を
  確かめ、**距離だけ 1 km に変えて同じ id の下で下流まで再計算**し、拒まれる引数では**元の結果が戻って
  下流に印が付く**こと。⚠ これは利用者が #R735 の完成条件として書いた一連の作業そのものである。
- ⑪ **到達できること**——`js/gis-panel.js` が `sources()` / `toDataset()` / `toRaster()` を呼び、その節が
  実際に描かれ、走っている焼き込みが再描画をまたいで止められること。そして `data.query` の**引数
  スキーマ**に `spatial` が在ること（#R732 は evaluator と目録に書いて、**模型が見る一覧に書かなかった**）。

### `tests/shell-gis-upload-raster-checks.test.mjs` (#R749)

13 本。**格子は計算できたが、見ることができなかった**——その配管を端から端まで測る。
本物の `js/map-ui.js` の upload closure を、**記録する描画器**と stub の document に対して評価する
（`tests/shell-gis-upload-style-checks.test.mjs` (#R738) と同じ boot）。

- ① 格子は**エンジン自身の動的画像**に載る（geojson source も 3 レイヤーも作らない）
- ② ⚠ **行はエンジンに訊く。** stub の `imageRowLatitudes` は**どんな等間隔の歩き方でも出ない
  緯度**を返すので、その呼び出しを無視した塗り手は偶然にも一致できない（#R195 の 895 km ずれを、
  この塗り手について訊いたもの）
- ③ 尺度の無いバンド（全部同じ値／全部欠損）は**名前で断る**。2 つは**別のコード**
- ④ 凡例は**絵を塗ったその集計**（欠損の画素も、宣言された nodata も NaN も両方数える）
- ⑤ 消したら canvas ソースも消える ／ ⑥ 属性着色は名前で断り、**凡例を消さない**
- ⑦ `classifyRaster` が返しうる拒否は全部、**同じファイルの中に文を持つ**（集合はコードから拾う）
- ⑧ **画像を断る描画器は成功と報告されない**（#R739 と同じ規則を格子について）
- ⑨ ⚠ **カーネルのバイトが動いて版が動いていなければ落ちる**。台帳は
  `scripts/gis-kernel-versions.mjs`、ハッシュは**改行を正規化してから**取る（門の判定が走者の
  性質にならないように）
- ⑩ GeoTIFF は**地物の機械に入る前に**格子として取り込み経路を出る
- ⑪ 2 つの新しい読み手（`js/gis-geotiff.js` の `refusals()` と `js/gis-warp.js` の `refuse()`）の
  拒否が全部、`js/map-ui.js` の `reasonText` に文を持つ
- ⑫ ⑬ ⚠ **配線が描けていることは通電していることではない。** 検査の中で組み立てた本物の
  GeoTIFF のバイトを、読み手 → warp → レジストリの契約 → 塗り手へ**通す**。実測: 2 つの
  module は互いの `affine` の形が違い、**両方とも自分の検査では緑**のまま、落とされた
  GeoTIFF はその継ぎ目で断られていた
- `tests/gis-raster-integrity-checks.test.mjs` は GDAL 3.12.2 が作った内部マスク付き TIFF を常駐・範囲・COG 経路で読み、
  記録された無効画素と NoData の除外を確かめる。COG への書き出しから取得への総量、出典、分類の品質条件、
  ローカルファイル上限を超える Blob の範囲読取も照合する。


⚠ **付随して分かったこと（#R749）**——`tests/shell-i18n-locales-checks.test.mjs` (#R231) の zh / zh-hans の inline 被覆は
**百分率の文字列を `/100\.0%/` で照合する**ので、`6299/6300 = 99.98%` は「100.0%」に丸められて通る。
その陰に **#R743 で入った未訳の 1 文字列が 1 ラウンド隠れていた**（今回 40 件増えて分母が動いた瞬間に出た）。
⚠ **閾値は動かしていない**——直したのは欠けのほうである。丸めが「ほぼ 100%」を「100%」と読ませる構造は
残っており、件数（`6339/6339`）で述べれば消える。

### `tests/gis-query-semantics-checks.test.mjs`

Atlas 照会は、取得済みの行を処理し終えても、部分取得や古い入力版を結果に残す。
退避済みチャンクを用い、属性照会では形状を読まないことと、座標照会では非同期で読み戻せることを測る。
GIS の通常の演算・保存経路を通し、大整数の識別子、左右同名列の単位と数量、タイムゾーン宣言と
夏時間の欠落・重複を検査する。

### `tests/geo-gis-geotiff-checks.test.mjs` (#R749)

17 本。⚠ **検査用の TIFF は検査側のライターがバイトから組み立てる**（実装の関数を 1 つも使わない）。
II と MM が同じ配列を返す／strip と tile が一致／4 つの圧縮が無圧縮と一致／predictor 2 が効いている
（無視した再構成と 20 画素以上違うことも測る）／`GDAL_NODATA` が **NaN** になり実在の 0 は 0 のまま／
地理参照の無い TIFF と BigTIFF が名前で断られる／`refusals()` がソースの拒否と**同一集合**であること／
`read()` が呼ばれるまで画素を展開しないこと／ctx による中止。

### `tests/geo-gis-raster-checks.test.mjs` (#R749)

11 本。⚠ **参照は warp の外**（前方 affine の定義・`js/geodesy.js` の半径から書き下した haversine）。
恒等 warp が 1 画素も動かさない／EPSG:32654 の往復が四隅と中央で一致／90° 回転 affine の転置が全画素
厳密一致／**NaN 1 画素が 4 画素に増えない**（nearest 落ちが効いている）／`method` 省略と不明の拒否／
`align` の規則未指定・不明・`grids-disjoint`／`categorical` の拒否と、整数だけでは推測しないこと／
**70°N で出力画素の実距離を測地で測る**／中止と進捗／CRS 未申告と壊れた affine の拒否。

### `tests/geo-gis-project-checks.test.mjs` (#R749)

7 本。⚠ **不変条件は「到達した答え」ではなく「元の欠陥」で書く**。宣言した型と単位が保存と再読み込みを
**越えて失われない**／読み手や出典が述べた単位が**利用者の宣言として復元されない**／いまのデータで
成り立たない宣言は**無検証で写さず** `refused` に名前付きで出る／処理レコードの版が違えば
`engineChanged` に出る／**測れなかった（null）ときに「同じ」と報告しない**／古い
`RECORD_VERSION` のレコードに**今の版が代入されない**／取り消し履歴は保存されない。

### `tests/geo-gis-sources-checks.test.mjs` (#R749)

9 本。上限で切った取得が `all` と名乗らない／画面外を捨てている供給元が `all` と名乗らない／
**全世界の bbox を渡しても、タイルしか持たない供給元は `all` にならない**（この層が作られた理由）／
`toDataset()` の `provenance` から `coverage` が読める／`region()` が 1 画素ずつの `sampleAt` と
同じ値を返す（参照は素の `sampleAt` ループ）／オフのレイヤーは**空の成功ではなく** `layer-not-visible`／
`list()` が手書きの一覧ではない。

### `tests/geo-gis-datasets-checks.test.mjs` (#R729)

7 本。**データセットと処理の基盤**（正本 [`GIS-CORE.md`](GIS-CORE.md)）が主張していることを測る。
⚠ ④ の母集合は #R735 で `js/gis-raster.js` を含むようになった——`js/gis-ops.js` は格子カーネルの拒否を
**そのまま返す**（理由はカーネルのものが一番役に立つ）ので、そのコードもパネルに届く。
⚠ 本物の `js/geodesy.js` を**ブラウザと同じように評価して**（`export` を持たないので import できない）
本物の `js/gis-datasets.js` / `js/gis-ops.js` / `js/gis-project.js` を動かす——stub を書くと
**実物より高機能な fixture** になり、その欠陥を原理的に見られない（#R621）。

- ① **列の型は値から測る**——`pop` という名の text 列と、名前で何も言っていない number 列が
  両方正しく判定されること。`12 km` は text。空セルは型を決めず数だけ隣に持つ。`2020` は number。
  `03/04/2020` は text（読む人によって違う日になる）。列の集合は全地物の**和集合**。
- ② **連鎖が 1 つの台帳の上で走る**——filter → buffer → clip → aggregate が**登録 4 回**で、
  `lineage` が 2 つの取り込みまで遡れること。5 km の円の**球面**面積が 78.5 km² 近傍であること。
- ③ **本当に拒む**——線の内向きバッファは `inward-buffer-needs-area`、切り取りの窓が面でなければ
  `geometry-type`、環を 1 つも持たない面は `no-clip-polygons`、読者の列を上書きする集計は
  `output-column-in-use`、存在しない列の条件は `unknown-field`。
  ⚠ **0 件は答えであって失敗ではない**（`{ok:true}`）。
  ⚠ 幾何カーネルが来る前の 3 つの拒否はここに無い——上の #R732 ② ③ ④ が**仕事として**測る。
- ④ **返しうる拒否コードに、全部 9 言語の文がある**——⚠ **両側を構文から集める**。
  `js/gis-ops.js` / `js/gis-project.js` / `js/gis-core.js` / `js/gis-layers.js` /
  `js/gis-raster.js` / `js/gis-expr.js` / `js/gis-datasets.js` / **`js/gis-sources.js`**（#R749）が返す集合と
  `js/gis-panel.js` が文を持つ集合を突き合わせる（`tests/file-import-checks.test.mjs` #R576 ⑩ と同じ形）。検査に一覧を
  書くと、次に増えた 1 件が黙って落ちる。実際に**綴りが 2 つに割れていた 1 件**をこれが出した。
- ⑤ **保存は本体とレシピを分ける**——取り込みは features ごと、処理は**段だけ**。入力が先に書かれる。
  `setParams` で半径を 5→10 km にすると面積が 4 倍になり、レシピが**新しい半径**を持つ。
  再読み込みで取り込みは中身ごと、処理は**もう一度走って**戻る。
- ⑥ **クエリはレジストリを問い合わせの瞬間に読む**——`run` と `catalogue` の入口に `syncUserTables()`
  があり、登録先が `TABLES` **そのもの**で、外れたデータセットが表でなくなること。
- ⑦ ⚠ **登録は「読まれた」ところにあり「描かれた」ところには無い**——`addFC` に登録が入ると、
  読者が分析結果を描くたびに「ファイルが出典」を名乗るデータセットが増える。`js/gis-core.js` が
  レンダラに直接触らないこと、`sourceCrs` を名乗るのが**仕様が WGS 84 を固定する 3 形式**だけで
  あることも同じ検査が測る。
### `tests/atlas-capabilities-checks.test.mjs` (#R728)

3 本。ISS の 3 通りの問いで `search()` が返す行が 12 以下で先頭が `layers.satellites` であること／
`readReply` が turn schema の鍵を持つ JSON 形の文を空にし、散文と parse 済みの返答は従来どおりであること／
偽の衛星モジュール（5°・62°・20° の 3 通過）で `satelliteFacts` が 3 本を列挙し掠めに印を付け、カタログが
「通過モードは無い」と言うこと。

### `tests/atlas-capabilities-checks.test.mjs` (#R727)

5 本。レジストリにカタログ文を束ねて `search()` を**実際に走らせ**、ISS の 5 通りの問い（日本語・英語）で
`layers.satellites` が 1 位になること／頻出語で最長ブロックが勝たないこと（`min(1, 2/df)`）／Latin 語が語として
照合されること（«iss» は «missile» に無い）／正確な別名（100 点）が文書得点（天井 30）を越えられないこと／
空振りの文が「持っている id で直接呼べ」と言うことを測る。

### `tests/atlas-dispatch-checks.test.mjs` (#R726)

16 本。本番の Atlas に 14 問を投げて読者として読んだ結果から出た欠陥を、**モジュールを node で評価して**測る:
回答契約の `heading` が ATX 記号を剥がすこと／本文からの地名抽出が改行をまたがないこと／本文由来の 1 語候補は
ambiguous でも並ばないこと／厳格ジオコーダが `namedetails=1` で問い `featureNames` を **geo-resolve から受け取って**
（写しを持たずに）照合すること／`research.historicalMap` の観測器が `factions` で、同じ件数の描き直しが
`completed` になること／`camera` 観測器が到着を待つこと／`layers.baseDisplay` が登録・schema・カタログ・
dispatch の 4 か所に揃い `find_capability` で届くこと／`mechanical()` が成功結果に `text` を載せること／
`find` の空振りが探索を終わらせる文であること／衛星・天気・経路の結果が事実を運ぶこと／過去年のハイライトが
era の面を使うこと／状態記述が勢力図・era 政体・天気／衛星カードを述べること／人格に `workspace` 節があり
internal 呼び出しには載らないこと／`map.clear` が `clear` 観測器で、消すものが無ければ `already_clear` になること。
### `tests/atlas-progress-checks.test.mjs` (#R725)

5 本。作業一覧の**引数の欄**が、能力自身の宣言から来ることを測る。⚠ **本番が見つけた欠陥**
——#R723 の欄は `a.name || a.place || a.country || …` という**11 個のキー名の一覧**で、
本番の実ターンでは**全行が空**だった（走った `map.compose` は主題を `title` に持つ。12 個目の綴り）。

- ① **本番が実行した 4 つの引数そのもの**（`IntMapAtlasExec.execute` から採取）で、各行が主題を出すこと。
- ② **レジストリ全件の掃引**——schema が宣言する全引数に値を入れ、選ばれたものが必ず
  「enum を持たない文字列」であること。⚠ **数と真偽は文字列として渡す**（モデルは `zoom:"10"` と
  書く）。そうしないと「宣言された型」の規則に到達せず、外しても緑のままだった。
- ③ **推測しない**——schema の無い id・渡されていない引数・空白は**空欄**（推測は「何をしたか」について嘘をつく）。
- ④ **順序と必須が食い違う 1 件**（`chart.compose` は free=[title, source]・required=[kind, source]）で
  **能力の宣言順が勝つ**。最初に書いた「必須を優先」は、この 1 件で**図表の題名ではなく出典**を出した。
- ⑤ **行動の `type` が主題にならない**——21 の schema が `type` という名の引数を宣言している
  （今日は全部 enum なので ② の規則が既に拒む）。**機構ではなく不変条件**を述べてあるので、
  `type` が自由文字列で宣言された日にこれが落ちる。

⚠ **6 種の変異で全部鳴ることを確かめた**（キー名の一覧を戻す／enum を通す／必須優先を戻す／
未知の id を推測する／空白を通す／宣言された型を無視する）。**うち 2 つは最初生き延びた**
——④ は差の出る 1 件を測っていなかったから、②は数を数として渡していたから。

### `tests/r753-account-menu.spec.js` ＋ `tests/shell-account-checks.test.mjs` (#R753)

6 本＋3 本。**アカウントのボタンとアカウントメニュー**。⚠ **このパネルのログイン後の半分は、
これまで一度も試験されていなかった**——`tests/r168.spec.js` は自分の頭でそう書いている
（「currentUser は届かない。hermetic policy が Supabase を塞ぐし、資格情報を試験に置くわけには
いかない」）。塞がっているのは**通信**であって**セッション**ではない: supabase-js は
`getSession()` を localStorage から答えるので、**期限が未来のセッション 1 個**で
`refreshCurrentUser()` が走り、本物の `openAccountMenu()` が開く。その後にこのモジュールが
プロジェクトへ出す要求（プロフィール行・当日の利用行）は hermetic policy の意図どおり全部落ち、
モジュール自身の catch が受ける——**通信の無い端末でこのパネルが耐えるべき状態そのもの**。

- ① **広い画面のボタンはアイコンを持たず、携帯では逆にアイコンがボタンである**
  （計算値と実測の箱。34px であることまで）。
- ② **ログイン後の経路でシートが開き、日次の計器を 2 つとも述べる**（2 行・2 本のバー）。
- ③ **`.acct-*` の規則で何にも当たらないものが無く、パネルの class で規則の無いものも無い**
  ——#R488 の形。`acct-danger` は**規則が無いまま**出荷され（#R231 の註が述べている区切りは
  一度も描かれていなかった）、`.acct-color` は**使う者がいないまま**残っていた。
  ⚠ **いま当たらない ＝ 死んでいる、ではない**（`.acct-ai-out` は残 0 の色、
  `.acct-ask-danger` は破壊的な確認）。手書きの除外表ではなく、**その class をモジュールが
  書いているか**で分ける——状態の class は `js/auth-ui.js` に在り、消えた部品の class はどこにも無い。
  ⚠ CSSOM を歩くとき、**入れ子 CSS のブラウザでは CSSStyleRule も `.cssRules` を持つ**
  （空）。「`cssRules` があれば入れ物」とすると**52 個あるうち 0 個**しか見えない。
- ④ **確認と入力がシートの中で起き、Esc は上にあるものから閉じる**（確認 → シート → 開いた
  ボタンへ focus が戻る）。
- ⑤ **Google のセッションに、持っていないパスワードの欄を出さない**。
- ⑥ **パネルが何も投げていない**。

⚠ **この spec は deep tier（nightly）で走る。** 実測 594 / 1,970 / 574 ms ＝ 表の 2 秒で、`CORE_MAX_S`＝1 を超えるから——**価格であって好みではない**（`scripts/tiers.mjs`）。
**push を門で守るのは同じ回の checks 側**（node・`npm test` に内包）で、#R620 と同じ関係にある。

checks 側（node）は、ブラウザに言えない 2 つだけを述べる: **window.confirm/prompt/alert を
持たないこと**（問いは 1 つの `_acctAsk()` を通る）と、**残り回数をこのファイルが計算し直さない
こと**（`aiUsageSummary()` が唯一の答え）。⚠ 後者の綴りは**語境界で測る**
——`HOST.aiUsageSummary` は `HOST.aiUsage` を部分文字列として含むので、素朴な包含検査は
この回が依拠している呼び出しそのものを禁じてしまう。

### `tests/atlas-progress-checks.test.mjs` (#R746)

3 本。**作業一覧が印字する所要時間**を測る。本番で見出しの時計が `1m58s → 1m59s → **1m60s**
→ 2m00s` と数えていた（分と秒を別々に丸めていたので、毎分 0.5 秒だけ必ず起きる）。

- ① **存在しない時刻を印字しない**——0〜5 分の全境界の前後 ±1.2 秒を 10 ms 刻みで掃く。
- ② **自分が名乗る精度より真値から離れない**——① だけなら「常に 0m00s」でも満たせる。
- ③ **時計が逆走しない**——① ② はどちらも**列**を見ないので、境界で戻る時計を見逃す。

⚠ `fmtMs` は private のままで、`Date.now()` を動かして `done()` に塗らせる
（**読者の画面が塗られるのと同じ経路**。検査のためだけの export は `tests/layer-boot-graph-checks.test.mjs` #R175 ③ が禁じる）。

### `tests/atlas-progress-checks.test.mjs` (#R744)

6 本。**進行表示が 1 種類であること**を測る。#R723 の一覧は自分の見出し（「Working」＋ターンの
合計時間）を持ち、**同じターンについて泡の中のシマーも同時に出ていた**——本番の実測は
「Working 40.5s」と「Researching」が上下に並んでいる状態。⚠ **重複していたのは語だけで、
合計時間は残る**（②）。

- ① **見出しがいま起きていることを言い、同じことを言うものが他に無い**——考え中で始まり、
  操作が走ればその操作の語になること。加えて**泡の中の印は文字を持たない**こと（`live()` で
  戻したあとも）。
- ② **ターンの合計は見出しに残り、それは行が持っていない数である**——操作を一瞬で終わらせ、
  その周りで**待つ**ターンを作り、見出しの数が**行の和より大きい**こと。⚠ この 1 本は最初
  「合計はもう出ない」を測っていて、**間違ったものを測っていた**（重複していたのは語だけ）。
- ③ **取り消しが探す綴りで、作業中の返答が今も見つかる**——印は**泡の子孫**であること、
  見出しの語は `.atl-b` の中に無いこと、呼び出し側 2 か所が今もその綴りを名指すこと。
- ④ **停止の注記は印を置き換える**——実物の `markCancelled` に、**文字を持たない印**という
  このラウンドが新しく渡す入力を与えて訊く。
- ⑤ **語が変わっても、シマーしている要素は作り直されない**（要素の同一性で訊く。作り直すと
  アニメーションが 0% から再開する＝文字を比べる検査には見えない欠陥）。
- ⑥ **詳細は見出しの後ろにあり、その見出しが開く**——見出しの markup と折り畳みの CSS。

### `tests/atlas-progress-checks.test.mjs` (#R723)

5 本。**Atlas が回答中に読者へ何を見せているか**を測る。⚠ **ソースを読まずモジュールを評価する**
（#R505）——測っている欠陥のうち 3 つは**順序の**欠陥（何がいつ消え、いつ戻り、いつ外れるか）で、
ソースからは見えない。そのために必要な最小の DOM（`className` / `innerHTML` の代入が子を捨てる
こと / `insertAdjacentElement` / class 選択子だけの `querySelector`）をテスト側に持っている。

- ① **済んだ段が次の段が始まっても画面に残る**——`view.flyTo` → `research.brief` → `data.weather` の
  ライフサイクル事象を流し、3 行とも一覧にあり、走っているのはちょうど 1 行であること。
  （旧実装は要素 1 つを毎段上書きしていたので、6 段のターンは 1 語ずつしか見えなかった）
- ② **能力の一覧が母集合である**——`makeAtlasCapabilities({})` を読み込み、`category` の集合を取り、
  そのどれかに言葉が無ければ落ちる。加えて **登録されていない id でも「考え中」と名乗らない**
  ことを直接訊く（#R744 以降は `phaseWord('think')` に語を訊く——印が文字を持たなくなったので、
  `stageHtml()` に訊き続けると**空文字列との比較で常に真**になる）。⚠ 後者は**測って足した**——前者だけでは fallback を「考え中」に書き換えても
  **緑のままだった**（母集合の全 category に言葉があるので fallback へ到達しない＝空虚な主張）。
- ③ **道具 1 本ごとの compose が印を奪わない**——`ai.innerHTML` の代入で `.atl-stage` が消えることを
  まず確かめ（これが欠陥そのもの）、`live()` が戻すこと・一覧は泡の子ではなく兄弟なので消えないこと・
  `done()` がターンの終わりに印を外すことを測る。印は語であり、同時に**取り消し走査が探すもの**。
- ④ **走り続ける一覧が残らない**——`done()` を呼ばずに次の返答を開いても、前の一覧が「作業中」を
  主張しなくなること。出口を全部数え上げる代わりに、**返答が 1 つ増える 1 か所**で守っている。
- ⑤ **綴りの一覧が戻っていない**——`_STAGE_OF` / `_STAGE_TXT` が `js/atlas-console.js` の**コード**に
  無いこと（`scripts/code-only.mjs` で剥がす。両ファイルの**説明文**はその名前を書いているので、
  生テキストで引くと済んだ撤去を失敗と呼ぶ）。

⚠ **5 本とも、書いた直後に変異で鳴ることを確かめた**（行を上書きする／category の言葉を 1 つ落とす／
fallback を「考え中」にする／`live()` を無効化する／`done()` の撤去をやめる／次の返答で前を閉じない／
綴りの一覧を戻す）。**最初 1 つが生き延び**、それが ② の後半を足した理由である。
### `npm run check:bordersame` — 今と同じ位置の国境が、過去でも今の線で描かれているか

`scripts/hist-border-continuity.mjs --check`（オフライン・4 スレッドで約 2 分）は、**全世界**を、記録自身から読んだ日付の掃引
（日付の分かる記録＝OpenHistoricalMap と CShapes は各々の範囲を 10 年ごと、それより前は historical-basemaps の全ての枚）で測る。
年や国を選ばない。時代の国境の記録線のうち今の国境（Natural Earth 1:10m）の位置誤差の内にある長さと、そのうちまだ
記録の粗い線で描かれる長さを測る。照合は地図と同じ `js/border-same-place.js` の `samePlace` で行う。
現在の境界と一定区間を並走し、史料がその日付に異なる線を示していない部分を照合する。近接するだけの交差は、単年計測の `nearKm` で読める。**照合する記録のどの日付でも、粗いまま描かれる長さが記録した測定（`tests/hist-border-continuity-baseline.json`）より増えたら落ちる。**
減った分は `--update` で記録する。固定の上限は持たない（下がるほど良い）。
史実の側（1900 年のアルザス＝ロレーヌは今の線にならない、1950 年の独仏国境・1900 年の北緯 49 度線・スイスは
今の線になる）は `tests/hist-border-continuity-checks.test.mjs` が年と場所を名指して確かめる。
どの記録を照合できるかの根拠（今の線からの距離の分布）は `--errors` が出す。

### `npm run check:histlineprecision` — 描かれている歴史の線を、新しく足す線と同じ精度の基準で測る（目標 0 km）
`scripts/hist-line-precision.mjs --check`（オフライン・`data/border-detail` が要る）。`data/border-coast.js` が印を付ける全束について、
描かれる環の長さを 2 種類の欠陥として記録ごとに数える。**generation**＝切り方（宣言された許容値＋座標が示す丸め）が詳細線の基準
（0.0005°・5 桁）より粗く、その行に詳細線（`data/border-detail`）も無い環。**source**＝位置そのものが数 km ずれると継ぎ目で実測された記録
（`js/hist-courses.js` `RECORD_PRECISION`）の環——破線で示しても欠陥のまま数え、史料で引き直した区間（`data/hist-courses.js`）だけ引く。
台帳 `tests/hist-line-precision-ledger.json` は**下げる方向にしか動かない**（`--update` は記録ごとに小さいほうを取る・`npm run regen` が回す）。
増えれば赤。目標は 0 で、出力の作業一覧（km×表示される年の大きい順）が次に直すものを決める。
もう 1 つの欠陥 **doubled** は、国境の線が同じ境界を描く第 1 級区分の線と 1 本にならず、横に並ぶ km（1750・1850・1900・1925・1936 年。
国境を 1 km ごとに標本化し、区分の線から 0.11 km を超え 25 km 以内なら 2 本。今と同じ区間は除く・`borderAdminSeam`）。同じ台帳で下げる方向だけ・目標 0。
継ぎ目・掃引・順位の計測は引数なしで走る（何も書かない）。
`tests/hist-frontier-ownership-checks.test.mjs` は両レイヤーで同じ描線を使う条件を直接検査する。
同日に確認できる共有辺、並走・交差する区分線、詳細タイルの残余と出典、国境がない場合の保持を確かめる。
### `npm run check:histfidelity` — 出荷した歴史地図を、形ではなく**主張**として測る (#R730)

境界照会・区域統計の回帰では、円内の小さな飛地、資料の部分取得、日付変更線をまたぐ分割区域を測る。地点履歴では愛知県の公式年版の共通域と最終観測後の推定を照合し、編入や主権の切替日を確認する。衛星比較では観測率と欠測の意味が、Atlas から GIS の区域統計・書き出し・保存復元まで同じ値を保つことを測る。

`scripts/hist-fidelity.mjs --check`（オフライン・約 3 秒。`npm test` と `ci.yml` の両方が呼ぶ）は、
上の門が測っているのと**同じバイト**に別の問いを出す。上の門はどれも**形**を測る——リングが閉じ、
span が順序どおりで、どの世紀にも在force の単位がある——そして**そのすべてが緑のまま**、地図は
令制国 48 国と五畿七道の道を紀元前 200 年から描き、壱岐国・安房国・東海道・山陰道・西海道を 1900 年にも
今日も描き、上海の共同租界とフランス租界を上海が生まれる前から描いていた（廃藩置県は 1871-08-29）。
**整った span は、誰かが述べた span ではない。** 測るのは 3 つで、**3 つを同時に読む**:

- **unsourced span** — 上流が述べていない開始日から描かれている行。**0 でなければ落第**。
  ここだけはラチェットではなく、ハードな不変条件である。
- **double claim** — 同じ admin_level の単位が**同じ土地を**同じ瞬間に主張する組（小さい方の内点の 25% 以上が
  他方の中）。`js/hist-scale.js` の `claimKind` で継ぎ目 1,986・重複 151・係争 1,710 に分け、どれも
  **増えたら落第**。⚠ 以前は名前と span だけで組を作り、土地を見ていなかった——同名の別の郡まで数えて
  45,450 組だった。第1級の組は `data/hist-claims.json` に書かれ、ページの注記がそれを数える。
- **coverage** — その年に地図が政体の中に置いている陸地のうち、**第1級の区分が描かれている割合**を
  0.25° の陸地格子で測る。政体の母集合は `data/cshapes.js` / `data/hist-borders.js` /
  `data/hist-eras.js` で、**どの記録がどの帯を答えるかはその記録自身から導く**（`js/time-borders.js`
  の定数を写さない）。観測の正本は `data/hist-fidelity.json`（紀元前 500 年から 2019 年まで 18 年ぶん・
  `measured` にその測定日）。**被覆は目標**（利用者の指示 2026-12-02）: 目標は史実が分かっている土地の 100% で、記録した数は
  そこまでの床——年の被覆・政体ごとの被覆（名前と土地で同定）・陸地の 2 つの割合のどれかが 1 か所でも記録より下がれば落第。
  被覆には、区分の記録の単位に加えて、追跡資料が変わっていないと言える今日の単位の土地（`js/admin-continuity.js` の «T»）を数える。
  出力の先頭に年代ごとの現在値と 100% との差を出す。`--update` が床を記録し直す。
  実測（2026-12-02）: 1500 年 5.1%・1800 年 27.4%・1900 年 66.0%・2000 年 95.6%・2019 年 99.1%。1900 年に第1級の
  区分が 1% 未満の政体は 132、**一部だけ**が 45、丸ごと（95% 以上）が 76。測る関数は `js/hist-knowledge.js` の `measure()`。
- **holes / claims ledger** — `data/hist-coverage-holes.json`（**埋めるべき一覧**: 穴ごとに、下にある現代の国と空いている理由）と
  `data/hist-claims.json` は観測の写真で、出荷済みの束から測り直したものと**一致しなければ落第**。
  `--update` が撮り直す。
  ⚠ **被覆だけを見て上げてはならない**——最も安い上げ方が「誰も置いていない年に単位を描く」ことで、
  それがこの門の 1 番目の測定そのものである。だから 3 つは 1 つの門が同時に読む。

`--report` は政体ごとの表を、`--year 1900 --in 128,30,146,46` は**その年その枠に実際に描かれているもの**を
そのまま並べる。後者は便利機能ではなく、`.agents/rules/historical-verification.md` §2-1 が要求する
読み方である——令制国はそれで見つかった。集計はすべて緑で、1900 年の日本の一覧が
「滋賀県, 壱岐国, 安房国, 東海道, 山陰道, 西海道」だった。

⚠ **この門が測れない 3 つを、含みではなく明示で書く。**

- ① **上流が述べた日付が、史実として正しいかは測れない。** 測っているのは「誰かが述べたか」だけである。
  実測: Wikidata は和泉国の廃止を 1861 年、河内国を 1881 年と述べており、OHM の 1871-08-29 のほうが
  正しい。述べられた日付どうしの食い違いは、機械には多数決にしか見えない。**史実の側の検証は
  人間の仕事として `.agents/rules/historical-verification.md` が引き受ける。**
- ② **`seam`・`identical` と、本物の係争を区別できない。** 数えているのは同名・同レベルの単位が
  1 つの瞬間に重なる組だけで、年精度の継ぎ目（上流が 1852..1853 → 1853..1889 と書く形）も、上流の
  重複も、Alaska boundary dispute や Essequibo のように**2 つの主体が実際に主張した土地**も、同じ
  「二重」として出てくる。だから内訳は**ラチェット**であって、0 を目標にしていない。
- ③ **被覆の分母は「地図が政体の中に置いている陸地」である。** 国境記録が薄い年は分母も薄い——
  紀元前の数 % は「区分が無い」だけでなく「その年に描かれている政体がほとんど無い」ことも意味する。
  年をまたいで割合を比べるときは、分母が同じ記録から来ているかを先に見ること。

### `npm run check:histnotdrawn` — 描かない記録の 1 件ごとに、認める理由と調べた典拠を要求する

`scripts/hist-not-drawn.mjs --check`（オフライン・1 秒未満）は上の門の**反対側**。上の門は「述べられていないことを描く」を
拒み、こちらは「描けたのに描かない」を拒む（正本 `.agents/rules/history-coverage.md` §3）。`scripts/hist*` の
ディレクトリを**発見して**歩き、手書きの記録（スクリプトが `writeFileSync` する生成物は除く）の中の描かない欄
（`unresolved`・`stillUnresolved`・`notDrawn`・`withheld`・`deferred`・`pending`・`skip`・`skipped`）を深さを問わず全件読む。
1 件ごとに: `reason` が認める 3 コードのどれかで、根拠を持つ（`unstated-in-every-source` は `{source, url, lacks}` を
異なる URL で 2 典拠以上）／認めない理由（部品に合わない・一覧が不完全・ライセンス不明・上流に日付が無い・後の PR・精度が足りない）を
コードでも文でも述べていない。規則より前の記録は `scripts/hist-not-drawn-loans.json` の**貸し**（ファイルと欄ごとの件数と
期限）だけで通り、期限を過ぎる・件数を超えると赤。`--list` が全件と欠けているもの、`--tighten` が直した分だけ貸しを下げる。
検査は `tests/no-retreat-gate-checks.test.mjs`。

**出荷する束が述べる空白も読む。** `data/hist*`（`.gz` を除く）のうち、最上位に `refused`（国ごとの拒否）・`unplaced`・`years[].holes`（`data/hist-coverage-holes.json` の穴と国ごとの理由。陸地は現代の区分輪郭と Natural Earth の海岸線から判定する）を持つものを**形で**見つけ、1 件ごとに描かない記録として数える。生成器の理由コードは `BUILDER_REASONS` で §3 に分類する（`undated`・`no-set-floor`・`before-set-floor` → 上流に日付が無い、`no-identifier`・`never-whole`・`no-outline` → 部品に合わない、`withheld`・`unplaced` → 典拠を挙げていない）。分類に無いコードは赤。`--owed` は貸しごとに残り件数／貸した件数・期限までの日数を出す（地域セッションが返す一覧）。検査は `tests/hist-region-cover-checks.test.mjs`。

### `npm run check:histregioncover` — 今と同じ所を、過去の日付で消していないか

`scripts/hist-region-cover.mjs --check`（オフライン・約 20 秒）は `.agents/rules/history-coverage.md` §2 の 6（**消しすぎ・劣化も赤**）の計器。CShapes の窓 1886–2019 を 5 年おきに掃引し、0.25° の格子で、その年に描かれる政体が Now と同じ名の政体で・現代の第一級区分（`data/admin1-world.json.gz`）の下にあり・その年に第一級区分が描かれていない地面を**消去**として km² で数える（その区分自身の `P571` がその年より後なら記録された変更として除く。日付が無いことは除く理由にならない——連続が既定）。現代の輪郭を引き継いで描く地面は、実描画と同じ `r.todayAt` で格子の中心ごとに判定する。名前は、その年に描かれる第一級区分が**どの言語でも**名を持つこと（0 件でなければ赤。地図の読み手 `js/time-admin1.js` `nameOf` は読者の言語→英語→出典が書いた名の順に出す）。国境は `check:bordersame`、基図は `tests/hist-basemap-continuity-checks.test.mjs` が測り、この門はその 2 つが在ることを確かめる。1886 年より前は政体の名の語彙が違い「Now と同じ政体か」を名で訊けないので測らず、そう述べる。既に消えている km² は基準ではなく**貸し**（`scripts/hist-region-cover-ledger.json`・年ごと・期限付き）で、年が貸しを超える・貸しの無い年に消去がある・期限を過ぎて残る、のどれでも赤。`--update` は貸しを**下げる方向にだけ**書き直す。検査は `tests/hist-region-cover-checks.test.mjs`。

### `npm run check:histcontinuity` — 過去の日付の地方区分が今と同じ線か、追跡されていない土地を今の線で埋めていないか (hist-admin-continuity)
`scripts/hist-continuity.mjs --check`（オフライン・約 2〜4 分）は、ページが使う `js/admin-continuity.js` の関数を、出荷した束と追跡の台帳
（`data/hist-admin-continuity.json`）と世界の今日の第1級区分の輪郭（`data/admin1-world.json.gz`）に対して評価する。年も場所も選ばない——
日付は記録の届く範囲から掃引する（記録の最初の世紀から 1800 年まで世紀ごと、1800 年から 20 年ごと、記録が述べる最新の開始年）。
各日付で、⑴ 追跡されていて変わっていない土地に面する今の線が描かれない長さ（`lostToday`）が 0 km、⑵ そこに記録の粗い写しが描かれる
長さ（`doubled`）が 0 km、⑶ 「後から始まった」を変更の証拠に使う行はどれも記録が開始日を**述べている**、⑷ **目標であって観測ではない**:
資料が無くて描けない長さ（`lostUnknown`・国別の作業一覧、目標 0）は増えてはならず、描く長さ（`kept`）は減ってはならない
（`data/hist-continuity.json`、出荷物の測定と一致しなければ落ちる。`--update` で取り直す）、⑸ 追跡の台帳が入力
（`scripts/histadmin/iso3166-changes.json`・`scripts/histadmin/systems.json`・`data/hist-admin-fill.js` の `inception`）から再導出できる
（`node scripts/build-hist-admin-continuity.mjs --check`。調査した制度の成立日の後に ISO の構成変更か Wikidata の設立がある項目は拒む）。
出力の先頭に日付ごとの描く割合と残りの km。`--date YYYY-MM-DD [--in w,s,e,n]` はその日付・その場所で今と違って描かれる単位と根拠を列挙する。
⚠ 門は束と関数を測り、ブラウザの今の線（OpenFreeMap のタイル）は測らない——そこは `tests/r530.spec.js` と本番の検証が見る。
### `tests/history-fidelity-checks.test.mjs` (#R730)

7 本。**どれも直した姿ではなく、元の欠陥に対して書いてある**——各本が古い挙動を置き直し、門が
気づくことを測る: 出荷した 3 層に**誰にも帰せない下限から描かれる行が 1 行も無い**こと／令制国が
大宝律令（0701）に始まり廃藩置県（1871-08-29）に終わること／**開始日だけを述べて終了日を述べない
単位は「いまも在force」なので、導出した終了日を受け取らない**こと（これが無いと Distrito Federal が
畿内から 1871-08-29 を受け取る）／**1 件の証言は制度の合意ではなく、導出した span は区間でなければ
ならない**こと／行を元の下限へ戻すと `check:histfidelity` が実際に落ちること／時計が届くどの時代にも
観測があり、門が `package.json` と `ci.yml` に宣言されていること／
`.agents/rules/historical-verification.md` が恒久の文脈として読み込まれること。

### `tests/gis-*.test.mjs` — GIS 基盤の 12 本（#R819 と最寄り圏）

`tests/gis-chain-audit.spec.js` は実ブラウザで GeoJSON と GeoTIFF を描画なしで取り込み、
登録された範囲・欠測数を読めることと、データセットを後から明示的に描画できることを確かめる。

**どれも「直した姿」ではなく「元の欠陥」に対して書いてある**（[[intmap-restate-the-defect-not-the-fix]]）。
「キャッシュが効く」「複数の runtime を作れる」「扉が増えた」は**実装についての文**で、
昨日の答えを返すキャッシュ・1 つの registry を共有する 2 つの runtime・こちらで計算して `used` と
名乗る扉を、どれも緑で通す。

| ファイル | 本数 | 何を測るか |
|---|---:|---|
| `gis-aggregation-checks` | 9 | `areaWeightedMean` が**区域内の地面**で重み付けられること（実測の 10.89 と 55）／**既定は動いていない**こと／「交差するか」と「どれだけ寄与するか」が別々に訊かれ、地面を持たない member と値が読めない member が**別の欄**に数えられること／量が**列から**読まれ、著者が記録されること。⚠ 返り値の形ではなく**答え**を、実物の registry と実物の op を通して測る |
| `gis-index-checks` | 18 | 偽陰性ゼロを**種別ごとに、索引を外した走査に対して**（索引どうしを比べると両方が同じだけ間違っていれば緑になる）／継ぎ目が特例でないこと／**既定の候補集合が動いていない**こと。⚠ ③ は**この回の前のファイルを実際に走らせて採った digest** との照合で、今日のソースから期待値を組み直さない（[[intmap-co-designed-reader-cannot-falsify]]）／仕事の計器が本当に仕事を数えていること／`auto` が名前ではなく測定で選ぶこと |
| `gis-sources-checks` | 16 | 窓は出せるが絞り込めない供給元で、**どの条件がどこで効くか**が計画され記録されること／**上限で切れた頁を濾したものを答えにしない**こと（`plan-unsatisfiable`）／`coverage.answeredBy`／申告と実測を並べて食い違いを名指すこと |
| `gis-staged-acquire-checks` | 13 | **`kind:'staged'` が読者にも Atlas にも出ない**こと——後段が `js/gis-ops.js` の filter で走り、橋の中に書いた比較で走らないこと／解消した理由が**消されずに「解消した」と述べられる**こと／`analysis` が取得条件の語彙に在ること |
| `gis-topology-checks` | 16 | 単体では完全に妥当な 2 つの区域の**重なり・隙間・合っていない共有境界**が、件数ではなく**幾何として**返ること／許容幅が呼び出し元のもので、許容した隙間も**測って返す**こと／⚠ **両端がつままれた薄片が `gaps` では出ない**ことを含む |
| `gis-warp-checks` | 10 | 抱えた常駐量が**読者が検算できる形で報告**され、書き出す先が在れば**実際に上限が効く**こと／同じ warp を別の割り方で走らせて**同じバイト**になること／**総量が再標本化を生き延びる**こと——⚠ 箱では原理的に保存できない**回転した格子**の上で測る。⚠ areal の参照値はこの検査の中で `js/gis-raster.js` の閉じた式から組み、測る対象の外に置く |
| `gis-worker-checks` | 9 | 式のカーネルと幾何演算が**本物のスレッド**で答えること／止めが**1 回の巨大な演算**に届き、半端な答えを残さないこと |
| `gis-geometry-portable-checks` | 6 | factory が**自分のバイトから組み直されて**答えること／同じ演算が両スレッドで**同じ JSON** を返すこと／運べないものが**形を複製する前に**名指されること／⚠ **その分類が主張ではないこと**——宣言された全演算を、dep を抜いたカーネルに通して、事前判定どおりの拒否が出るか確かめる／公開の答えが動いていないこと（`geom-2` 据え置き） |
| `gis-worker-dispatch-checks` | 7 | **受け口はあったが呼び手がいなかった**——`expr.rows` は登録済みで、`js/` にペイロードを組む者が 1 人もいなかった。同じ式が両経路で**画素単位で同じ格子**を出すこと／運べない式が実行前に判定され、主スレッドが同じ答えを出すこと／数値規則が**2 つ目にならない**こと（U+00A0 を含めてセル単位で一致）／中止が途中結果を答えにしないこと |
| `gis-cache-checks` | 7 | 条件が 1 つも動いていない問いが**二度計算されない**こと／**5 つの条件を 1 つずつ動かす**と別の答えになること（⚠ 対照つき——同じ鎖 2 本は**同じ鍵**になるので「常に違う」では通らない）／切れば #R783 の経路と答えに戻ること／**引いた記録が食い違えば捨てて op が走る**こと |
| `gis-voronoi-checks` | 8 | 最寄り圏が**窓を隙間なく分ける**こと（面積の和と窓の相対差 < 10⁻⁹——境界を両側が別々に描くと隙間が出る）／無作為な点が**総当たりで求めた最寄りの地点**の圏にあること（許すのは §2.9 の描画許容の帯だけ）／いちばん遠い場所が **0.05° の格子の総当たりより遠く**、その点の最寄り距離そのものであり、上界が述べた許容に収まること／全球・極・日付変更線・地点 1〜4・赤道上の 30 地点・**共円だらけの経緯度格子**に別の枝が要らないこと／同じ位置の 2 行・MultiPoint・拒否・同じ入力で同じバイト・版の台帳と組み込み・Atlas の案内文／**結合に失敗した行・作れなかった圏があれば上界を null にし記録を partial にする**こと（直す前のファイルで赤）。⚠ 参照は検査の中の総当たりで、カーネルの近傍集合に訊かない |
| `gis-network-checks` | 13 | **つながりの答えを総当たりと突き合わせる**——媒介は全最短路の数え上げ／最大フローは辺の部分集合の列挙で見つけた最小カット（返したカットは両端を切り容量の和が流量）／代替経路は全単純路の列挙／障害の損失は壊れた網の Floyd–Warshall。費用が欠けた辺は長さで代用せず除外して数える。標本は述べて再現する。中止は効く。実データは海底ケーブル網×台湾海峡 |
| `gis-semantic-layer-checks` | 9 | 述べていない facet が `unstated` のまま（推測で埋めない）／buffer の半径・系譜を通した basis が**導出**されること／**現在の国境で数えた列を過去の期間の形へ結ぶ**と警告／別種の結合キーと重ならない期間／量が禁じる集計と宣言された規則との矛盾／形の悪い宣言は名前つきで拒否／警告は op の結果を変えない／Atlas の扉（`semantics:true` の記述・確認のみ・`strict` の拒否・実行結果に載る警告） |
| `logistics-network-checks` | 7 | **鉄道で港へ届く距離を、鉄道グラフの再計算と突き合わせる**——簡略化で落ちた分岐点を 200 m 内の端点で結び（交差は結ばない）／最寄り k 港の探索を総当たり Dijkstra と照合／実在の 5° セルで「最寄りの港を塞いだ再計算＝第 2 ラベル」／同梱ファイルは外洋港・昇順・有効な添字・ヘッダにモデルを述べる／発電所のファイルがデータベース全件（全燃料・重複なし・宣言した件数） |
| `generic-capabilities-checks` | 5 | **同梱データは、作られた 1 つの問いではなくデータとして問える**——`rowTables` の索引が宣言どおり（`data-tables.mjs --check`）／宣言された表が全部 `data.query` の表で列と出典つきで一覧に出る／発電所が全件（10 GW 以上の水力が引ける）／「港の 30 km 内の火力」と「最寄りが当該港の都市と次の港」が専用能力なしの問い合わせで答えられる／座標の無い表も絞り込み・並べ替えできる |
| `generic-capabilities-2-checks` | 6 | **宣言の残りと、宣言を書ける形の拡張**——束の宣言が索引どおり・各 builder が `withRowTables` で宣言を保つ／コードをキーにした記録（空港・国の基本事実）が表／行自身の別の欄を指す経路（`c.[w].n`＝当選者。1824 年は先頭の候補が当選者ではない）／制裁・世界遺産・検問所が条件で引ける／2 つの束の結合（港から 20 km 以内の稼働中の原発）が専用の能力なしで答えられる |
| `gis-runtime-checks` | 12 | 同じ id を使う 2 つのジョブが互いの数を答えないこと——⚠ **2 つの本物の realm**（worker thread）で測る。プロセス内の「別 runtime のつもり」は、この検査自身の帳簿を測ることになる／片方を終えてももう片方が動くこと／解放時に飛んでいた呼びが**必ず決着する**こと／単一 runtime の経路が #R783 のままであること／**`scope-conflict` が守っているものを守り続ける**こと |

### `tests/drawing-tools-and-objects-checks.test.mjs` (#R782)

5 本。**モジュールを評価して測る**（#R505）——Draw の「解像度」スライダーが何をするかは走っている
関数の性質で、ソースの綴りではない。①**描かれる線が、スライダーが残した折れ線と頂点単位で一致する**
（全設定で。⚠ これが**撤去した機構の回帰**である——「`smoothPath` という綴りが無いこと」を測ると、
別の名前で滑らかにし直すビルドで緑になる）②解像度 0 では捕捉した軌跡そのもの③スライダーは実際に
粗くする（頂点数は単調に減り、**最大折れ角は増える**。⚠ 単調減は `<=`——RDP は底を打つので厳密な
減少はその平坦部の位置を測ることになる）④面積はスライダーに不変（#R8c）⑤捕捉が 1.5px より細かく、
札が「平滑化」と言っていないこと。⚠ **4 本が変更前のビルドで赤くなることを確かめてある**（④ は
不変の契約なので緑のまま）。

### `tests/history-admin-coverage-gate-checks.test.mjs` (#R719)

9 本。門の側は**壊して鳴るかを測る**（合成の root を作って `--check` を走らせる。#R680 の仕掛け）:
階層の admin_level が**集合として**不整合なら落ちる（重複・穴）／1 階層 1 レベルは通る／
世紀の穴は落ちるが「単に遅く始まる階層」は通る／**名前の天井を述べていない階層**は落ちる／
穴埋め記録から 1 単位を落とすと「1国は丸ごと」が落ちる。描画の側は `js/map-tools.js` の
**捕捉の細かさ**だけが残っている（線を面積の追跡より細かく採ること）——⑧ が測っていた
Catmull–Rom スプラインは #R782 が撤去した。

`tests/hazard-pandemic-model-checks.test.mjs` (#R575)（13 本）はパンデミック・シミュレーターの**数理そのもの**を測る——
外部監査が挙げた 12 の性質を、ソースを読むのではなく **engine を node で走らせて**確かめる:
人口保存（各国・毎 step・`S+E+I+R+V+D = 初期人口`）／**再生速度から独立**（engine の中に `speed`
という語が無いこと、および 1 回で 400 日回した状態と 50 日を 8 回回した状態が完全一致すること）／
免疫 0 か月で NaN も Infinity も負も出ないこと／潜伏 0 日でも人口が増えないこと／**I が 0 でも E が
残っていれば終わらない**こと／累計感染が単調であり `R+D+I` と一致しないこと／移動量 0 なら他国へ
渡らないこと／同じ種は同じ流行・別の種は別の流行になること／R₀<1 は減り R₀>1 は増えること／
初期免疫を上げるほど流行が単調に小さくなること／**新しい変異株を持つ国はその時点でちょうど 1 国**で
あること／点の散らしが多角形の外へ出ないこと。⚠ 13 本目は UI 側の契約で、`js/playground.js` に
`speed` を掛けた確率と `T.R+T.D+T.I` の攻撃率が**戻ってこない**ことを見張る。
⚠ 11 本目（変異株）は**種を 1 つではなく 6 つ**走らせる。変異株の発生は 1 日 0.0014 のベルヌーイ
試行なので、1 つの種で 900 日なら**3 回に 2 回しか起きない**——`seen > 0` は落ちるまでコイン投げに
勝ち続けていただけで、行き先の抽選が変わった瞬間に落ちた。測っている性質は 1 つも緩めていない。

`tests/history-era-display-checks.test.mjs` (#R682)（7 本）は、歴史国境レイヤーが「いま何を描いているか」を
述べる文を測る。⚠ **ソースを読まず、モジュールを評価する**（#R505）——`js/time-borders.js` を `vm` の
文脈に載せ、同梱の `data/hist-eras.js` を `window.__HISTERAS` として渡し、時計を実在の年へ動かして
`note()` / `coverage()` / `typeNote()` に訊く。そうしないと測れないのがこの回の性質だから:
**文の数は、source に載っている当の FeatureCollection の数である**（`shownFC`）。ソースに「141」や
名前なしの「6,955 件」が書いてあることを確かめる検査は、**文と線が食い違った日にも緑**で、それがまさに防ぎたい
壊れ方（#R669 が令制国に立てた規則と同じ）。⚠ `data/hist-eras.js` の 54 枚**すべて**について名前あり／名前なし／分類の
内訳を束自身と突き合わせるので、1 枚について正しいだけでは通らない。枚どうしの空白も
「紀元前 10000 年と 123000 年の間には何も無い」という**数**ではなく、記録の隣り合う 2 項の関係として
測る（上流が間に 1 枚出した日に書き直さなくてよい）。⚠ **綴りは 1 つも固定していない**（#R488）——
9 言語については「9 本が互いに異なること」と「数えた数が入っていること」だけを測る。
⚠ `js/map-ui.js` が `opts.sub` を実際に描くかはこの検査の外（描画の事実なので、ビルド済みの本番で
実測した）。⚠ vm の realm が違うので配列の `deepEqual` は原型で落ちる——`.length` で測る。

`tests/hazard-pandemic-model-checks.test.mjs` (#R678)（10 本）は、シミュレーターの**入力**を測る——
症例の点をどこへ置くか、次にどの国へ届くか、その国に何ができるか、画面の数がどこから来たか。
3 本は**この回が測定によって決めたこと**を後の編集が黙って戻せないように置いてある:
① **重みが等しい／無いアンカーは、置換前の丸投げ巡回と 1 点も違わない配置になる**（最大剰余法＋巡回。
この性質があるから「重み付きの別関数」を作らずに済んだ）／② 90/9/1 の人口は 90/9/1 の点になり、
**千点あれば最小の町も 10 点を受け取る**（重み付けが「最大の都市だけに症例がある」に化けていないこと）／
⑤ **路線表に出発行の無い国の行は、路線表を渡す前と 1 ビットも変わらない**——「2014 年の表に無い」を
「どこへも飛ばない」と読ませないための保証で、同時に**直行便の無い国が到達不能にならない**ことも測る。
残りは、⑦ **出典が名乗る `for` がそのプリセットに実在する欄であること**（散文ではなく鍵なので、
欄の改名で attribution が迷子にならない。**COVID-19 の R₀ と IFR に出典が無いという事実も固定する**——
将来の編集が黙って全部に出典を付けたらこの行を書き換えねばならない）／⑧ `data/health.json` に
**COVID-19 の免疫列が無いこと**（ハイブリッド免疫は接種率ではなく、作れば MCV1 の列と同じ見た目になる）／
⑨ 観測は**形**を与え、スライダーは**人口加重平均**を与えること、かつ「未知の病原体」では効かないこと。
⚠ **spec は 1 本も足していない**——`check:testbudget` は suite 全体が天井ちょうど（81.0 / 81.0 分）で、
規則は「spec を足す回はどこかから時間を払う」である。実ブラウザでの確認はリポジトリ外の
使い捨てスクリプトで行った（#R675 と同じ扱い）。

`tests/smoke.spec.js` の **R766 ①②③** は、その到達可能性を**ブラウザで**測る——#R670 の検査は
「登録済みの `sim.*` が全部行を持つか」を**ソースから**数えており、`sim.*` ではない扉（データと分析・
比較ビュー・相関分析・地図データの読み込み・Playground・レイヤープリセット）を 1 つも見ていなかった。
本番 R765 を 18 幅で測ると、`#layer-tools` の **8 個すべてが全幅で `rect 0,0,0,0`** だった。
⇒ 測るのは **「帯が差し出す扉は、読者が開くパネルから到達できる」**で、扉は**列挙せず DOM から
数え上げ**、`elementFromPoint` で 1 つずつ訊く（[[intmap-visible-is-not-unoccluded]]）。
⚠ **「`#btn-gis-panel` が在る」は測らない**——それは**ずっと在った**ので、その綴りを書いた検査は
**出荷済みのビルドで緑になる**（[[intmap-restate-the-defect-not-the-fix]]）。
⚠ 下限は「1 つ以上」で**今日の個数ではない**（携帯では 3 つが作られないので、個数を固定すると
その差が不合格になる）。

⚠⚠ **なぜ独立した spec ではなく smoke なのか。** 新しい spec は `check:testbudget` の core 天井
（0.6 分）を壊し、しかも `scripts/tiers.mjs` の current-round 例外により**次のラウンドで deep へ
降りて、push でも PR でも走らなくなる**（[[intmap-deep-tier-rots-unwatched]]）——**3 度再発した
欠陥の検査としては最悪の置き場所**である。smoke は `CORE_ALWAYS` で**既に起動している**ので、
`scripts/test-budget.mjs` の言葉どおり「the assertions are free, the boot was the whole price」。
⚠ 携帯の面も**リロード不要**（`syncResponsive` が `resize` で `applyLayout` を回す）なので、
2 つ目の起動を買わずに両レイアウトを測れる。
⚠⚠ **パネルは「開いているはず」ではなく、読者と同じようにトリガを押して開ける。** 帯の運び先は
Tools パネル（デスクトップは `#btn-measure-menu`＝Tools ▾、携帯は `#m-fab-tools`＝Map tools シート）の「分析」節で、
閉じたパネルの中の扉は当然到達できないので、開けない検査は**製品を誤って赤くする**。帯の配置もパネルの
組み立て・開き・再構築のときだけ走るので、開くことが置き場所を確定させる。
同じ suite の **tools-out-of-layers ①〜④** は、Tools パネルの 4 節と全行（行のコマンドがカーネルにあるか）・Layers に
道具の行と帯が無いこと（検索中だけ一致した道具が出る・プリセットは Layers に残る）・行のクリックで道具が開いて
メニューが閉じること・携帯幅のシートが同じ節と同じ行を持つことを測る。独立した spec にしないのは上と同じ理由
（実測: 別ファイルにすると `check:testbudget` の core が 0.9 分、天井 0.3 分）。
⚠⚠ **スクロールは待つのであって、時間を測らない。** `scrollIntoView` のあと 120ms 寝る初版は
**3 回に 1 回落ち**（実測: 812 高の画面で中心が y=890。落ちる扉は毎回違う）。矩形が
viewport に入るまで**ポーリング**し、入らなかった扉は `reach:false` として報告する（嘘をつかない）。
⚠ **測定の罠**: ペインが合成されていないとシートの transition が進まず `top` が動かない
（[[intmap-raf-zero-is-not-a-product-defect]]）。**screenshot を 1 枚挟むと進む。**

⚠⚠ **変異検査を回すときは 1 本ずつ `-g` で走らせる。** `tests/smoke.spec.js` は
`test.describe.configure({ mode: 'serial' })` なので、先頭が落ちると後続は「did not run」になる
——それを**「緑だった」と読むと、不合格を出せない検査を出せると誤判定する**
（[[intmap-co-designed-reader-cannot-falsify]]）。実測: `_placeLayerTools` を `return;` で潰すと
**①②③ すべてが単独実行で赤くなる**（`-g` を使わないと①しか赤く見えない）。

**インストールできるアプリ（installable-app）——smoke の末尾 5 本と node 検査 11 本。**

`tests/smoke.spec.js` の **installable-app ①〜⑤** はブラウザにしか答えられないことを訊く: ① Chromium 自身の
`Page.getAppManifest`（errors 空）と `Page.getInstallabilityErrors`（空）、アイコンが 200・PNG ② Atlas の
view.locate がエミュレートした位置へ地図を動かし、**同じ読み取り**から位置の点と精度円を描く ③ 方位磁針の下の
`#btn-locate` が同じことをし、地図の中心が位置に乗っている間だけ `.on` ④ 許可が無いと「拒否」と言う
⑤ 殻が満ちてから `setOffline(true)` で開き直すとアプリが開き通知が出て、復帰で「再読み込み」に変わる。
⚠ **独立した spec にしなかった**——新しいファイルは未計測の p75 で core と全体の天井に課金される（上の前例）。
①〜④ は smoke の起動を使い、⑤ だけは**自分の起動を払う**: 試験全体の設定は Service Worker を塞いでいる
（`playwright.config.js`）のに、⑤ の主題は worker そのものなので、`serviceWorkers:'allow'` の文脈を自分で作る。
最後に置くのは、オフライン往復が共有ページに残らないようにするため（⑤ は別の文脈で、共有ページは触らない）。
⚠ **位置エミュレーションの実測**: 1 回目の読み取りに続けて同じ文脈で 2 回目を読むと（以前の view.locate →
`IntMapLocate.start` がそうだった）**2 回目は永久に返らない**。② が「同じ読み取りから描く」を測るのはこのため。
Node 側は `tests/installable-app-checks.test.mjs`（manifest・アイコン・head の照合、maskable の安全域を実画素で、
殻の導出と拒否、`sw.js` を評価して install／activate／**オフラインだけの** navigation／不変資産と SWR、
`requestFix` の 5 理由、view.locate を実際に呼ぶ）。

`tests/shell-layer-panel-checks.test.mjs` (#R766)（4 本・147 ms）は**ソースが答えられることだけ**を測る
——運んだノードが捨てられる前に救い出されているか（**順序**）・二重の扉の判定が宣言からの計算の
ままか・`data-os-act` が実在するコマンドを名乗っているか・帯を動かす各経路のあとに再配置が走るか。
⚠ **到達可能性そのものはここでは測らない**——ソースを読むことは、この欠陥が 3 ラウンド生き延びた
方法そのものである。

`tests/shell-layer-panel-checks.test.mjs` (#R670)（3 本）は**到達可能性の正本**を測る。#R666 は
「LayersのToolsからアクセスできるように」に `#layer-tools` へのボタンで答えたが、そこは
**クラシックのドロップダウンの中**で、既定の読者には `display:none` の祖先の下で `0×0` だった
（本番実測。ボタンも OS アクションも正しく届いていて、**帯だけが描かれていなかった**）。
⚠ **#R258 ⑨ と #R261 ⑨ は手で書いた id の一覧**なので、あとから足された模擬装置を 1 つも見られない
——**手で書いた一覧は、そこに足されなかったものに気づけない**。この検査は一覧を持たず、
**登録済みの `sim.*` コマンドを数え上げて**、そのすべてが `js/map-ui.js` の行を持つことを要求する。

`tests/shell-layer-panel-checks.test.mjs` (#R666)（4 本）は**入口**を測る——`sim.pandemic` が OS アクションであること、
Layers ▸ Tools がその行を持ちコマンド経由で押すこと、`#btn-playground`（**どこも作っていない id**）
への配線が消えたこと、Atlas が**モードを選ぶ前に**モジュールを取りに行くこと。

`tests/hazard-pandemic-model-checks.test.mjs` (#R666)（10 本）は**数値そのもの**を測る。2 通目の外部監査が挙げた 4 件は
**すべて実測で確認された**もので、engine を走らせて確かめる: **平均潜伏日数・平均感染日数が設定値と
一致する**こと（以前はインフルエンザの潜伏 1 日が 2.31 日・麻疹の 11 日が 12.03 日）／**実現する R₀ が
設定した R₀ と一致する**こと（以前は 1.4 が 1.66・12 が 13.40。「1 未満なら減る」型の検査では見えない）
／確率 1 の遷移が**全員に毎回起きる**こと・確率 0.5 の遷移が 0.393 ではなく 0.5 になること（二項分布）
／**接種した人のうち防御された割合が効果と一致する**こと（以前は効果 0.4 でも 0.6 でも同じ 3,300 万人が
`V` に入った）／`SV` が保存則と感染力の**両方**に入っていること／**空の国に着いた輸入株が 100% その株**
であること（以前は 47.1%）／行き先が**分布**であり人口・陸境・空港規模を反映すること／
**有病率の足切り無しに小さな流行も出国でき、出国者の数が感染者の数とともに増える**こと／
`data/airports.json` と `data/country-facts.json` が閉じていること。

`tests/history-cities-checks.test.mjs` (#R689)（8 本）は、#R679 が「数で残した」歴史都市名の穴と、
その回が**書き留めておいて払わなかった**帰属表示を測る。①②は `LIC()` を**評価**して、
ライセンスが「attribution を言わない」「credit を負うのに払う行を名指さない」「負わないのに
名指す」宣言を拒むこと、そして**その宣言が自分の直列化を往復できる**ことを見る（最初の版は
`source !== undefined` で判定していて、JSON の往復が「無い」を `''` にするので、**自分が書いた
生成物の上で発火した**）。③は「行が導出なら LICENCE を出す」——母集合はファイル名の一覧ではなく
**行が自分で名乗る `derived`** なので、4 番目の上流はそれが収穫された日に含まれる。④は出荷物の
側から同じことを訊く: `data/hist-cities.json` の `rights` のうち attribution を負うものは、
`js/reference-data.js` に行があり、**9 言語すべての `pages.*.js` に説明がある**こと。

⑤〜⑧は被覆そのもの。⑤は**日付を言えない主張のラチェット**——開始を言わない span を持つ都市は
2,288、うち日付つきの証拠を 1 件も持たないのは 1,694。これは上流に無いものなので埋めず、
**増えないことだけ**を門にする（減るのは常に可（可＝許される））。⑥は「日付つきの証拠を持つ都市では、
日付つきの証拠が答える」——#R679 の並び順の不変条件で、⑤が直せない残りが**まさにその証拠を
持たない都市だけ**であることを示す。⑦は #R679 が開いたままにした問い（「読めない名前と、日付の
悪い名前のどちらが悪いか」）への答えが**並べ替えではなく言語欄の共有**であることを、
ヴォルゴグラードの 1700 年で測る。⑧は OpenHistoricalMap がもたらした被覆（AD 1000–1499 が
106 → 388 span）と、**その上流の span がすべて開始年を言う**ことを見る。

`tests/history-admin-build-checks.test.mjs` (#R695)（10 本）は、行政区分の単位が**読者の言語で読めるか**を
測る。①〜⑤は判定規則を**評価**する（`scripts/histadmin/names.mjs` は DOM もネットワークも時計も
持たない）——①違う名前を述べる単位が同じ Wikidata 項目を名乗っているなら**誰もそのラベルを
受け取らない**（Q724＝Maine を *Devonshire County* が名乗っている）／②同じ単位が時代ごとに
分かれているだけなら名乗ってよい（Provinz Brandenburg は 10 件とも Q700264）／③1 件だけの主張は
使え、**述べる名前が 1 つも無い組**は使えない／④埋めるのは**空いている欄だけ**で、Wikidata の
曖昧さ回避ラベルは地図のラベルにならない（規則は `scripts/histeras/match.mjs` の `plainLabel`
1 本）／⑤`name:zh` の字体は**実際に変換して**判定する。⑥〜⑩は出荷物の側から: **どの言語欄も
読者が実際に受け取れる欄であること**（`IntMapLang.htmlTag` で往復する。誰も読まない `zh` 欄は
バイトの無駄である）／**埋めない言語が埋める言語に勝っていないこと**／**出荷を絞っても収穫と
キャッシュは 9 言語ぶんであること**（戻すのに再取得が要るなら「1 行で戻せる」は嘘になる）／
Wikidata の裸の `zh` が**簡体側**であること（IntMap の `zh` は繁体）／第2級の単位の**半分以上が
出荷言語で読めること**。⚠ 天井の数そのものは門（`check:histadmin`）の側にあり、ここでは
繰り返さない——1 つの事実に正本を 2 つ作らないため。

`tests/hazard-pandemic-model-checks.test.mjs` (#R673)（11 本）は 3 通目の外部監査が挙げた 9 件を測る。どれも「模型が単純
すぎる」ではなく、**同じプログラムの 2 か所が同じ問いに違う答えを返していた**箇所である:
到達していない国でも**免疫が減衰し接種が進む**こと（以前は 1 つの `if (!seeded) continue` が感染の
算術と一緒にそれも飛ばし、**旅行者が着いた日がその国の公衆衛生の開始日**だった）／未到達国に配らない
ことが `vaccinateUnreached` という**明示された政策**であること／`S=0・SV>0` の国にも輸入が着くこと
（国内の感染力は両方から引くのに輸入は `S` しか見ず、**同じ人が隣人には感染し空港には感染しなかった**）
／`draw()` が**半端な人数でも期待値どおり動かす**こと（n=0.5・p=0.5 で 0.125 ではなく 0.25。
「1 人まるごとの Bernoulli を引いてから `min(n,k)` で切る」が払い出しを半分にしていた）／
どんな端数でも人口保存が崩れないこと／**120 か月は 120 か月で、「終生」は別の欄**であること
（`>=600 ⇒ ∞` の帯域内番兵が、Ebola の実在する 10 年を「∞」と表示させ、**同じ上端を触ると本当に
無限にしていた**）／**累計死者だけの国は現在症例の点を描かない**こと（描いていて、しかも赤だった）
／差分の署名が **21×2 の状態すべてを区別する**こと（`cls+sev×2` は 2 組を厳密に衝突させていた）／
プリセットの値がスライダーの格子を**そのまま通り抜ける**こと（Ebola の R₀ が engine 1.95・入力欄 2・
ラベル 1.9 の 3 つに割れていた）／「現在の世界」が**実在するワクチンと治療法から始まる**こと
（COVID-19 だけが両方 `false` で、画面の説明と算術が正面から食い違っていた。SARS は対照——
実在しないので `false` のまま）。
⚠ **7 件は変異テストで検出力を確認してある**——修正前の実装を 1 つずつ戻すと、それを名指す検査が
**7 件とも赤くなる**。「関数名がある」「綴りが一致する」ではなく、**振る舞いを測っている**（#R505）。
⚠ **`caseDotPlan` / `dotSignature` / `snapToStep` は `js/pandemic-model.js` の export である。**
DOM のクロージャの中にあったから外部監査に見つかり 11 ラウンドの検査に見つからなかったので、
`scatterCases()` と同じ理由で外へ出した。

⚠ **`tests/hazard-pandemic-model-checks.test.mjs` #R666 ⑦ は、それ自身が構造として無効だった。** `seed(i, cases)` が
`fromShare` に `null` を**固定で**渡していたので、`inject` の `if (fromShare) mixShare(…)` は
**一度も走らなかった**——株の割合を手で置き、種を播き、割合が変わっていないことを主張する検査は、
何も触らなければ必ず通る。#R666 の欠陥を実装に戻しても**緑のままだった**。`fromShare` は公開
シグネチャに入り、この検査は変異テストで赤くなることを確認してある。**引数が私有なら、その規則は
間違えようがない**（＝測れない）。

`tests/r575.spec.js` はその**ブラウザ側の 1 本**——engine を別ファイルへ出した以上、「import が
届いていない」「HUD がボタンを描かない」「地図のクリックが engine に届かない」は node からは
原理的に見えない。設定画面が出て、地図の click で流行が始まり、**日が進み**、点が 2 種類
（赤＝感染性・橙＝潜伏中）だけを名乗り、HUD がその両方と「1 点＝何人ぶんか」を印字し、例外が
1 つも出ないことを 1 回の起動で読む。

`tests/r530.spec.js` はその**ブラウザ側の半分**で、#R564 で 3 つ増えた——どれも node からは
原理的に訊けない: **印がレイヤーへ届いているか**（線の source が `imta-ln-src` で、しかも多角形の
数より features が少ない＝海岸線の写しが落ちている）／**z6 未満では深い層を取得もしないか**
（`window.__HISTADM2` が未定義であること。カメラが要る）／**区分名のクリックが記録の多角形を
輪郭にするか**（`IntMapOutline.current().geo` が `geomAt()` と JSON 一致すること）。
⚠ 3 つとも**同じ 1 回の時間旅行**の中で読む——束の解決を待ち直さないため（#R530 の値付けと同じ理由）。

`tests/r531.spec.js` はその門の**ブラウザ側の半分**で、これだけはファイルに訊けない——
印がレイヤーへ**届いているか**。#R531 以前は `imtb-line` に幾何があるかを測る spec が 1 本も
無かったので、**線の source が空でも全部緑**だった。

## 放射性物質の拡散モデル — `tests/file-import-checks.test.mjs`（12 本・#R576）

⚠ **10 本は、模擬の気象場を組んでモデルを実際に走らせて測る。** 外部からの講評が挙げた 10 点は
どれも「印字された数が、それを知る手段を持っていたか」の話なので、**ソース文字列の一致では
1 点も測れない**——#R505（ソースを読む検査は評価順序を見ない）と #R488（綴りを固定した検査は
死んだ機構を緑のまま残す）の同じ形である。風・雨・境界層を合成で組み、粒子を飛ばし、
**出てきたものについて**主張する。⚠ 上流を 1 回も呼ばないので、**今日の天気に依存しない**
（`js/radiation-model.js` は DOM も window も持たないので Node から直接 import できる）。

守っているもの: 開始時刻が要求した**瞬間**に最も近い時刻であること／粒子が**自分の高度の風**で
流れること／内側ネストが近傍を解像し、外側が遠方でも風の場であること／領域を出た粒子が
クランプされず**退役して数えられる**こと／拡散係数が摩擦速度と境界層から来ていて**気温から来て
いない**こと／run が終わったという理由で地面に何も落とされないこと／ピークが `1/√n` の誤差棒を
持ち、標本が足りなければ**数値を withhold する**こと／放出量が**事故 × 核種**であること／
法定区分が**それの存在する核種にだけ**出ること／初年度線量が**積分**であって掛け算でないこと。

残る 2 本は**配線**で、ここだけはファイルを読む——**物理の写しが 1 つであること**
（`src/radiation-worker.js` は `js/radiation-model.js` を import するだけ、`js/sims.js` は同じものを
import し、worker が無ければページで解いて `engine` で名乗る、`src/main.js` が client を読む）と、
**モデルが純粋であること**（`document` / `window.` / `IntMapLang` / `requestAnimationFrame` を
1 つも含まない＝worker で走れる）。

⚠ **「戻ってはならないもの」を見張る grep は 3 か所だけ**で、どれも走らせる検査の**中**に置いてある
——⑥ は `js/sims.js` から «settle the remainder»（終了時に浮遊分の半分を地面へ落とす行）が消えた
ままであること、⑧ は `js/atlas-console.js` が `SOURCES[x].bq`（核種によらない 1 つの放出量）を
読まないこと、⑩ はその回答文から `annualMSv`（「この線量率が 1 年続く」）が消えて `r.firstYearMSv`
に置き換わっていること。**存在しないことは、走らせても観測できない。**⚠ ⑩ の grep は**コメントを
落としてから**当てる——直しの上の注記は消した式をわざと引用しているので、区別できない grep は
「その欠陥を説明すること」を禁じてしまう。

## 位置引数の i18n 監査 — 要求する引数の個数と、床の分母

門そのもの（`npm run check:i18n` ＝ `scripts/i18n-audit.mjs --gate` と、その子の計器 13 本）の全体像は
`Architecture.md` §10.1 が正本。ここに書くのは、**その計器が何を数えているか**である。

- **「引数が足りない」の判定は、方針から導く。** `scripts/i18n-positional-audit.mjs` は
  `scripts/lang-policy.mjs` の `authoredLangs()` を読み、`pick()` が位置で解く 5 言語
  （en / jp / de / ru / es）のうち**方針がまだ書く最後の位置＋1** を要求する。いまは 2（en+jp）で、
  方針が 9 言語へ戻れば自動的に 5 へ戻る。⚠ **ここが 5 という直値だった間、憲法の改正どおり
  en+jp だけで書いた新しい文字列は「欠陥」として報告されていた**——方針が実行できない状態である。
  実測では当時 short なサイトは 0 件だったので、**改正後に最初の位置引数を書くまで誰も気づけなかった**。
- **言語別の被覆（＝床）の分母は「5 言語ぶんの組を実際に持つサイト」である。** 解析できた call site を
  そのまま分母にすると、ドイツ語の引数を 1 つも持たないサイトが「翻訳済みのドイツ語の行」として
  数えられ、**存在しない翻訳が、翻訳を削除から守っている当の数に積まれる**（実測: 改正後の最初の
  2 サイトで de/es/ru が 7,341 → 7,343 に上がり、門は床をそこまで上げろと言った）。
  組を持たないサイトは「未翻訳」でもない——**この計測の外**にあるので、数える前に返る。
- ⚠ **だから `tests/i18n-coverage-floor.json` の de/es/ru が 7,341 → 7,332 に下がっているのは、
  計測の訂正であって削除ではない。** 翻訳の行は 1 つも消えていない。
  ⚠ **「英語と同一の引数」を測る側は狭めていない**——ドイツ語の引数を実際に渡しているサイトは、
  今もドイツ語を渡し続けなければならない。これが「床」であって天井ではない、ということの中身である。

## 文書の検査 — `npm run check:docs` の規則一覧 (`scripts/doc-facts.mjs`)

Every rule this gate applies, by the name it reports itself under. `Architecture.md` §15.5 sends the
reader here for this list; adding a rule means adding a row.

| rule | it fails when |
|---|---|
| `scan` | the sweep did not reach the tree, or missed a document it is required to read |
| `app-size` | `Architecture.md` §1 no longer names what the app is made of, or writes a file count / size back into §1 or §3 (the counts move with every change; the rule prints them) |
| `edge-functions` | `supabase/functions/` and `supabase/config.toml` disagree, a roster document drops a name, or the standing instructions can no longer reach a document that holds the whole roster |
| `edge-count` | any document states an inventory size that is not the real one |
| `edge-roster` | a document writes the roster out and omits a function, or introduces it with a wrong count |
| `edge-shared` | a document enumerates `_shared/` and the list is not what is in the directory |
| `migrations` | a stated migration count is wrong, or a named `.sql` file does not exist (`sql-path`) |
| `serving` | a document still says the site is served from the repository tree or from OneDrive |
| `deploy` | a document still describes the gated Pages deploy as switched off, or `docs/RELEASE.md` stops saying it is on |
| `build-info` | the published build stamp is spelled with a leading hyphen |
| `usb` | a document other than `AGENTS.md` states the backup frequency |
| `languages` | `js/locales/`, `_langs.js`, `Architecture.md` and the README disagree about the languages, or a document writes the full roster of nine in codes the app only accepts as aliases |
| `alerts` | the warning-feed counts in `docs/MAP-LAYERS.md` / README disagree with `js/world-packs.js` |
| `app-shape` | a document still describes the app as one hand-written file with no build step |
| `anon-key` | a document puts the browser-side Supabase key in the entry page instead of `src/vendor.js` |
| `arch-split` | the current-state spec's map (`Architecture.md`) and its chapters (`docs/architecture/`, discovered by `scripts/architecture-spec.mjs`) disagree: a chapter the map's table does not name, a row pointing at a file without that `## N.` heading, a chapter the sweep did not read, or a chapter written back into the map. Green prints how many chapters and lines were read — a rule reading the map alone would read no chapter text |
| `arch-rounds` | the spec — `Architecture.md` and every chapter under `docs/architecture/`, each with its own line numbers — carries a round or pull-request reference, of any number of digits (`R1000` used to slip past a `R\d{1,3}` needle) — the history belongs in `dev-notes/` |
| `cesium` | a document describes the second engine as withdrawn while it ships |
| `monitors` | the area-monitors module and runner are gone from the tree, and a document names one of their removed pieces (the module, the runner, its tables or functions, a Monitors tab) on a line that does not say it is gone |
| `news-path` | the privacy policy describes a news path the switches in `js/app-body.js` do not take |
| `csp` | the CSP as `index.html` writes it is not the CSP the documents describe |
| `db-tables` | the migrations, the pgTAP structure test and the documents disagree about the tables |
| `legal` | the policy text has more than one copy, or a page stops loading it |
| `doc-index` | a prose document is missing from `docs/README.md` |
| `i18n-open-gap` | `Architecture.md` §10.1's open-gap numbers disagree with `scripts/i18n-pair-audit.mjs` |
| `named-path` | a document tells the reader to open a file that is not in the tree |
| `gate-lists` | an instruction document enumerating the gates does not name every `check:*` |
| `preview-port` | a document still states the preview port as a function of the round number, states a range other than `PREVIEW_PORTS` in `scripts/worktree.mjs`, or that range overlaps the per-checkout test servers |
| `dev-notes` | `DEV-NOTES.md` is not the fixed pointer `scripts/dev-notes.mjs --write` writes (it must list no entry), an entry is written the old way (`## R<N>` into `DEV-NOTES.md`), or an entry file is misnamed / lacks its front matter |
| `backup-shell` | a document launches the USB backup with a shell other than the one `AGENTS.md` §11.2 uses |
| `relay-guard` | a stated count of the functions sharing `_shared/relay-guard.js` is not the real one |
| `ci-gates` | `npm test` runs a source-side gate that no `ci.yml` step reaches |
| `deep-tier-when` | a document describes the nightly as running on a trigger the workflow's own `if:` does not name |
| `hist-cities` | the bundled historical-city record and the stated counts disagree |
| `volcano-eruptions` | a stated size of the bundled eruption record is not the real one |
| `capability-count` | a document states a size for the Atlas capability registry that is not what `js/atlas-capabilities.js` holds |
| `prompt-count` | `Architecture.md`'s system-prompt total or per-file breakdown disagrees with `EXPECTED_CALLS` in `tests/r285-checks.test.mjs` |
| `deep-tier-size` | a stated size of a test tier — in a document, in `package.json` or in `scripts/worktree.mjs` — is not what `scripts/tiers.mjs` derives |
| `histb-count` | the size of the day-exact border record below CShapes, as any tracked file states it, disagrees with `data/hist-borders.js` — or one of the nine source pages states that row without a number its English original states (see below) |
| `shrink-policy` | one of the three standing documents states the removal policy without the confirmation step, without forbidding it unilaterally, or without sending the reader to the 正本 for the Atlas carve-out |
| `section-refs` | a document names another document and a `§` number that document has no section for. The files that share the spec's numbers (so `Architecture.md` §7.4 resolves to a chapter) are the ones the map's table names — derived, not listed |
| `gate-callers` | `package.json` declares a `check:*` script that `ci.yml` never runs (`npm test` is not counted: it runs every declared gate by construction) |
| `bordercoast-rings` | a document states how many rings the border/coast record marks, and `data/border-coast.js` marks a different number (three documents said 25,506 while the bundles held 33,600 — the number came from #R564 own completion line and none of the three copies moved) |
| `chronos-sheets` | a document — **or a tracked file under `js/` or `scripts/`** (#R717) — states how many year snapshots `data/hist-eras.js` holds, in Japanese (`枚`) or English (digits **or** a cardinal word), and the record holds a different number |
| `chronos-units` | a stated unit or ring count for one of the historical admin tiers, or the count of era polygons upstream gave no name to, is not what the bundle holds |
| `chronos-bytes` | a stated MB weight of a bundle in `data/`, or of the two admin tiers together, is not what the files weigh in either convention (see below) |
| `histadmin-inforce` | a cell of the in-force table in `docs/MAP-LAYERS.md` is not what that tier holds in force on that year — re-derived with the builder’s own probe |

The last six of the #R403 batch are described below, after the Edge Function rules they grew out of.
The final three arrived in #R500; `tests/process-doc-facts-claims-checks.test.mjs` is what proves they actually go red,
and — as with `deep-tier-when` (#R407) — that test file is the only path by which they reach CI,
because the static job does not run `check:docs`. The last two rows arrived in #R628 and
`tests/process-doc-facts-sweep-checks.test.mjs` (#R628) (six tests) is theirs, for the same reason and by the same method —
mutation in a private copy of the checkout, with `--rule` so a mutation costs one rule's runtime
rather than the whole file's.

### ⚠⚠⚠ (#R717) `chronos-sheets` の母集合だけが `js/` と `scripts/` へ広がっている

`scripts/doc-facts.mjs` が掃くのは長らく**追跡された `*.md` と `package.json`** だけだった。
同じ出荷バイトについて同じ種類の主張をしている**ソースのコメント**と、**読者が開く出典ページ**
（`js/locales/pages.*.js`）は、どの規則の外にもあった。実測（#R717 当日・`data/hist-eras.js` の枚数）:
`js/hist-scale.js`・`js/time-borders.js`・`scripts/build-hist-borders.mjs`・`scripts/histeras/census.mjs`・
`scripts/asset-report.mjs`、そして**9 言語すべての出典ページ**が、1 枚少ない数を述べていた。
#R716 はこの形を 1 件見つけ、**その 1 ファイル・その 1 つの数**に向けた針で答えている
（[[intmap-discovered-list-is-a-photograph]]）。⇒ 母集合を git から取り直した。

- **英語の主張も読む。** 針は `枚` しか知らず、ソースのコメントと出典ページの英語は全部その外だった。
  数詞は**語で書かれていても数である**（正本は「Fifty-four frames」と書く）ので、英語の基数詞を読む。
  ⚠ **これは言語の数詞であって事例の一覧ではない**——単位・十位・teen が合成されるので、まだ誰も
  書いていない数も読める。⚠ 読むのは**憲法 §7 が IntMap の執筆言語と定める 2 つ**（`枚` と英語）だけで、
  第 3 の言語が数を語で書いた場合は下の残余に落ちる。
- **偽陽性は実測して塞いだ**（緩めたのではない）: ① 枚は**年で名指される**ので、束自身が持つ
  スナップショット年（1920・1930・1900・1960 …）は数ではなく名前として扱う、
  ② `#R518` のようなラウンド札は数ではない（数字の前の語境界が分ける）、
  ③ 「in N snapshots」は**どこに描かれるか**であって記録の大きさではない、
  ④ 3 つの束を名指して合計を述べる文（`120 sheets`）はこの束についての主張ではない、
  ⑤ 時代の限定は**直前の数**に掛かる（「54 world snapshots, 17 of them BC」を 2 件の落第にしない）。
- ⚠ **広い母集合を受け取ったのは `chronos-sheets` だけで、これは限界であって好みではない。**
  `chronos-units` は母集合全体を**錨なしで**掃き、`chronos-bytes` は**同じ文で直前に名指された
  `data/` のパス**へ数を結びつける。44 の文書に対しては健全だが、571 のソースに対してはそうではない
  ——実測で新しく出た 29 件の落第のうち **26 件が規則の読み違い**だった
  （`js/reference-data.js` の「N first-level units … from Natural Earth」は**現代の**束の話——
  ⚠ その N はここには写していない。この文書はこの規則の掃引の中にあるので、単位の名詞の隣に
  書いた数はそれ自体が主張として読まれる、
  `scripts/build-hist-eras.mjs` の「71.5 MB」は**上流のダウンロード**の大きさ、そして
  **小数点にコンマを使う言語（9 言語中 7 つ）では「34,03 MB」が「03 MB」と読まれていた**）。
  残る 3 件のうち**本物だった 2 件はこの回で直した**（出典ページの gazetteer の重さ 3.9 → 5.3 MB を
  9 言語、`js/tsunami.js` の bathymetry 1.26 → 1.29 MB）。**狼と叫ぶ針は次のセッションが緩める**ので、
  2 つの規則がこの母集合を受け取るのは、上の 3 つを学んでからである。

⚠ **(#R707) 上の 4 行が見ていないもの（残余を隠さず書く）。** Chronos の束の数は、その束を名指す
**文**または**ブロック**（1 つの箇条書き・1 つの表の行・1 つの段落）の中にあるときだけ主張として読まれる。
したがって:

- **同じ文の 2 つ目の MB は読まない。** `docs/FILES.md` は生のバイト数の隣に brotli 後の重さを書くので、
  最初の 1 つだけを「そのファイルの重さ」として扱う（brotli を毎回測り直すと実測 15.6 秒かかり、門が
  2 倍以上遅くなる）。2 つ目以降は報告行の「further MB figure(s)」に数え上げられる。
- **束を名指さない文の数は、主張として読まれない。** 実測 (#R707): `PRODUCT.md` の
  「…枚が数ピクセルずつしか占めない」は `data/hist-eras.js` も上流の名前も名乗らないので、この規則の
  外にある。数を足すときは、その数が何についての数かも同じ文に書く。
- **MB の慣習は 2 つあり、規則はどちらも受ける。** 実測: `docs/FILES.md` は MiB（11,116,066 バイトを
  10.60 と書く）、`docs/TESTING.md` / `docs/MAP-LAYERS.md` / `package.json` は 10 進（16,224,963 バイトを
  16.2 と書く）。差は 4.8% で、この規則が捕まえた drift はどれも桁が違う（10.4 → 11.1・16.2 → 19.4・
  25.4 → 30.5）。**どちらかに統一するのは文章の変更なので、指示なしには行っていない**（`AGENTS.md` §3-2）。

⚠ **(#R694) `edge-shared` is now proved by `tests/process-doc-facts-edge-counts-checks.test.mjs`, and
NOT through this script.** One run of `doc-facts.mjs` is ~7.5 s, so the sweep that actually matters
— *every* name in `_shared/`, dropped from *every* roster, is caught and named — would have been
four minutes and therefore would never have been written. The judgement was moved into
[`scripts/shared-roster.mjs`](../scripts/shared-roster.mjs), which `doc-facts.mjs` imports and the
test imports too, so the sweep costs milliseconds and there is still only one copy of the rule. The
same file also covers `check:archfiles`: that the `_shared/` roster may be line-wrapped at **any**
of its names, that a `js/` module described in the `supabase/` block does not count as described,
and that the gate is still red for the defects it exists to catch. This is #R575's lesson in a new
place — arithmetic nobody can reach is arithmetic nobody measures.

⚠ **`section-refs` resolves an ADDRESS; it does not read the sentence around it.** It fires only
where a document *names* the document it is addressing — in backticks or as a Markdown link — and
what it caught on its first run were addresses a session follows every round. The standing
instructions sent the end-of-round report to a subsection of §11 that does not exist, and sent the
USB mirror to another one; that chapter stops at 11.4. `docs/FILES.md` pointed twice at a section of
the Claude-side file that has stopped at §A-5 since #R503 moved the standing instructions out of it.
The aviation-source and photo-geolocation documents each carried one more. A dead section number is
not a typo — it reads as a promise that the rule is written down somewhere, and the reader who goes
looking finds a document that never mentions it.

⚠ **What it deliberately does not resolve, stated rather than implied**: a bare `§N` with no
document beside it (a self-reference, whose meaning depends on the sentence it is in) and a section
of an instruction sheet that is not in this repository. Two forms need more than a table of
headings: `Architecture.md`, `docs/FILES.md` and `docs/MAP-LAYERS.md` share **one** section-number
space — `CONSTITUTION.md` §6 declares it — so the three resolve as a single pool; and 「§3 の 5 番」
addresses an **item** of a numbered list rather than a heading, which is accepted only when the list
under that section really has a fifth item. That is the half that rots: the round that inserts an
item renumbers every reference to the ones below it.

⚠ **`languages` compares the SPELLINGS now, not only how many there are.** It used to count, and a
roster can be the right length with every name in it spelled the way the code does *not* key on:
this app's Japanese is `jp` and its traditional Chinese is `zh`, with the IETF spellings accepted by
`js/lang-registry.js` as aliases only. #R588 measured what that costs — an election pack written
against the alias set shipped 113 elections whose Japanese and Chinese notes reached nobody, and
every instrument stayed green because the fallback is a real string — and a session copies the
roster the document in front of it gives. Only a **complete** nine-name roster is read as a roster,
so a document naming an alias in order to explain the alias is untouched.

⚠ **Three rows were missing from this table before #R500** (`deep-tier-when`, `hist-cities`,
`volcano-eruptions`), even though the sentence above says adding a rule means adding a row. Nothing
compares the table with the rules it describes, so the list of what is checked was itself unchecked.

⚠ **The right-hand column paraphrases on purpose — do not quote a needle into it.** Several of these
rules are of the form *no document says X*, and this table is in a document they sweep. Writing the
row as the sentence it forbids makes the gate report this file. Measured while adding the table: two
rows did exactly that on the first attempt, and two more escaped only on a technicality (one needle
is case-sensitive, another wanted a shorter phrase). This has now happened thirteen times in this
repository; `scripts/doc-facts.mjs`'s own header assembles its needles from parts for the same reason.

### ⚠ (#R701) `histb-count` measures the nine languages without knowing a word of any of them

This rule holds the size of `data/hist-borders.js` — how many records, and how many transition
dates, the 1689–1885 window carries — against every place that states it. Until #R701 it did that
with a table of unit nouns, and **that table was made of English and Japanese**, so seven of the
nine shipped languages were outside the gate entirely. Measured across the 44 documents and the
rule's own carriers: **it read 8 claims where 30 were standing, and 14 of the 22 it could not see
were the same two numbers in the other seven languages** — ru 「1 411 записей … 881 различная дата
изменений」, fr 「1 411 enregistrements … 881 dates de transition distinctes」. Every instrument was
green, because the fallback for an unmatched sentence is silence.

⚠ **Adding seven languages' nouns to the table would have been the defect, not the fix**
([`no-ad-hoc-hardcoding.md`](../.agents/rules/no-ad-hoc-hardcoding.md)): a hand-written list of
nine translations falls out of date the first time a translator rephrases, and a tenth language
ships outside it on day one. So the nine pages are **not** measured by their nouns. They are one
authored sentence and its eight translations, keyed by the English original, which makes a
language-independent property available: **every number the 正本 states, each translation states
too.** That holds every figure in the row — the two counts, the file size, the relation totals, the
percentage, the polity range, both window ends — rather than the two a noun table can name.

- **Inclusion, not equality, and the direction was measured rather than chosen.** A translation may
  spell as a numeral what English spelled as a word (ja 「9 言語」 for «nine languages», 「3 回の
  分割」 for «three partitions»), so translations legitimately state *more* numbers — 65, 59 and 57
  against the 正本's 56. What none may do is drop one. On the nine as they ship: **56 × 8 = 448
  assertions, 0 missing.**
- **The roster is discovered from disk and then held to the shipped language count.** Writing it out
  here would be a third spelling of the same nine and would be wrong about two of them: the app's
  Japanese page is `pages.ja.js` while its language code is `jp`, and its traditional Chinese is
  `pages.zh-hant.js` while its code is `zh` (#R588).

The other half of the rule — the single-language carriers — was widened in two ways at the same
time, and one of them could not have been done without the other:

- **A number's scope is the smallest unit that names the record: its line *or* its sentence.** A
  line is a rendering artifact, not a unit of meaning, and a sentence that names the record on one
  line states its count on the next. That cost four claims, and two of them had been **stale since
  #R690 widened the window** — `js/time-borders.js` stated #R518's size in the present tense eleven
  lines above the paragraph holding the current one. ⚠ **A paragraph is not the unit, and that was
  measured before being rejected**: paragraph scope pulled in per-instant counts and other records'
  sizes — 11 false claims. #R694's shape, one rule over.
- **Grouped numbers are read whole.** The old needle took the 2–5 digits before the noun, so it read
  a thousands-separated count as its tail — the defect #R689 fixed in `hist-cities`. It was green
  only because every grouped statement happened to sit outside line scope, which means **widening
  the scope without this would have manufactured false failures the moment it arrived.**
- **The carriers are discovered, not listed.** This used to name two source files by hand (#R399's
  defect: the ledger rots wherever the list forgot to look). Everything git tracks is now swept,
  minus the generated bundles under `data/`, `dist/` and the change log — which legitimately quotes
  numbers that were true once.

**The residuals, stated rather than implied.** Counted by hand over every tracked file that writes
either number: **26 statements stand in the single-language carriers, of which this rule reads 10**
(plus the 448 held across the translations). The 16 it does not read fail for three separate
reasons, and none of them is «the table is missing a word»:

1. **Eight say `features`, and that word is deliberately not a unit here** (`Architecture.md`'s QID
   row, the English and Japanese source pages' QID sentence, `js/time-borders.js`,
   `scripts/build-histnames.mjs`, `scripts/histeras/harvest.mjs`, and twice in
   `scripts/histnames/records.mjs`). Every bundled record in this repo is a list of features, so
   the word does not say *which* record is being counted: with it in the set, a sentence naming this
   record while counting the aourednik overlay contributed one false claim and the per-year probes
   contributed two more. **22 claims at 3 false is worse than 12 at 0** — a gate that cries wolf is
   loosened by the next session that meets it.
2. **Seven wear a real unit but name the record only in a PREVIOUS sentence** (twice in
   `js/time-borders.js`, three times in `scripts/asset-report.mjs`, once in
   `scripts/build-hist-borders.mjs`). Reaching them means resolving the subject across a sentence
   boundary, and the cheap approximation of that — the paragraph — was measured and rejected above.
3. **One is a bare number in a table column** (`scripts/histnames/records.mjs`), with no unit at all.

What would close (1) and (2) is the same mechanism: a reader for the **grammatical role** of a
quantity — what noun phrase it modifies, and what that phrase refers to — rather than for the noun
sitting beside it. That is a separate piece of machinery, not another entry in a table, and it is
the only honest way to widen further.

`tests/process-doc-facts-histb-count-checks.test.mjs` (#R701) is what proves the widened rule actually
goes red — twelve mutations, including one per non-English language, both directions of the grouped
number, and the green-tree baseline that proves the widening added no false claim. ⚠ **That file
had to assemble its unit nouns from parts**: the sweep now reads it too, so a mutation table that
wrote a wrong count beside its noun as one literal made the gate report the test file. Fourteenth
time in this repository.

## The Edge Function inventory, across every document (`scripts/doc-facts.mjs`)

Four rules hold the same fact from different sides. `edge-functions` compares
`supabase/functions/` with the `[functions.*]` declarations in `supabase/config.toml`, and requires
`Architecture.md` to name every one of them in backticks — and the standing instructions to **reach**
a document that does, whether by naming the roster themselves or by sending the reader to the file
that holds it. ⚠ **That half used to demand the roster in the instructions themselves, and it pulled
against the other gate on that file**: `check:agents`' `doc-size` caps `AGENTS.md` at 32,768 bytes
because Codex drops the overflow silently, and a deploy inventory is 「今どうなっているか」 rather
than 「どう働くか」. So #R628 moved the 正本 to [`AGENT-SETUP.md`](AGENT-SETUP.md) §9, where the
deploy command it belongs to already lived, and asked this rule the question that actually matters
to a session about to deploy — can the instruction it reads lead it to the complete list?
`edge-count` checks every
**stated size** of that inventory. `edge-roster` checks every document that **writes the list out**.
`edge-shared` checks every **enumeration of `_shared/`**, which is a library directory rather than a
function and so is invisible to the other three.

⚠ Until #R399 the count half read **two hand-written filenames and one sentence each**, and six
documents drifted underneath it without a single red run. Worth keeping in mind when writing any
rule of this shape:

- **A hand-written list of documents to scan is the defect.** `docs/FILES.md` was never added to it,
  so the ledger's numbers were free to rot; `SECURITY.md` and `SECURITY-ARCHITECTURE.md` were never
  looked at at all. The sweep now visits every current-state document and the only filename left in
  the source is `Architecture.md`, named to demand **more**: §6.2 is the 正本 for this number, so if
  it stops stating one, that is a failure rather than a quiet skip.
  ⚠ **(#R628) …and «every current-state document» was itself hand-drawn until this round.** The
  universe was two non-recursive `readdirSync` calls — the repository root and `docs/` — which is
  not the same thing as *the documents*: `fonts/README.md` carries a permanent instruction about
  every glyph the app draws **and** the copyright and licence notice the OFL requires to travel with
  the bundled faces, and it sat outside every rule in this file, not excluded but never looked at,
  because it is one directory over. So did `.github/pull_request_template.md`. The universe is now
  **discovered** — git's own list of tracked `*.md` — and each exclusion carries the reason it is
  one (the `DEV-NOTES` history, which legitimately quotes what was true once; `.agents/`, swept
  separately as the instruction documents; the `.claude/` and `.codex/` renderings, which
  `check:agents` holds to their source; and the untracked machine-local credentials file). ⚠ An
  empty answer from `git` falls back to the old two directories, because a sweep that reads nothing
  passes everything.
- **A needle that never fires looks exactly like a passing check.** The old pattern required a
  literal asterisk between the noun and the digits. The standing instructions bold the whole phrase
  — asterisks *before* the noun — so their number was never once compared with the tree. It stayed
  right for another reason entirely: the per-name roster check.
- **`.match()` answers for a whole file with its first hit.** A document whose first mention is
  correct can carry a second, stale one forever. That is exactly what happened in the deploy runbook,
  directly above a command list that already ran the right number.
- **(#R694) A window is a length, and a length is not a relevance.** `edge-shared` read a
  **260-character window** after each `_shared/` mention and needed the closing bracket inside it.
  `docs/FILES.md` wrapped its roster over three indented lines, the close landed at ~290, the group
  came back `null`, and the roster was skipped entirely — so the gate printed «_shared/ holds 11: …»,
  **naming all eleven**, while passing a document that listed nine. Cutting the same roster to eight
  pulled the close back inside the window and it went red at once: what decided whether an omission
  was caught was the **length of the text**, not the omission. An inventory is now read to its
  matching bracket with no cap, and a bracket that never closes is a **failure** — «I could not read
  it» must never leave as «it is fine». The same rule also excused any list of **fewer than three**
  names, so dropping nine of eleven was caught and dropping nine of ten was not; the count was never
  what made a passage an inventory. What does is that the mention is of the **directory** rather than
  of a file inside it — `_shared/newsgeo.js`（＝ブラウザの `js/newsgeo.js` と1バイト同一） is a true
  sentence about one file, and reading its bracket as a roster calls it ten names short.
- **(#R694) A mutation anchored on a spelling measures last year's spelling.** `tests/process-doc-facts-edge-counts-checks.test.mjs` #R399 ①
  pinned the literal roster text, so **adding two files — correctly, to every document — turned CI
  red** because the anchor was no longer in the tree (the #R488 / #R530 shape). Mutations are now
  written as the **breakage**: read the real directory, drop one name from whatever the document
  actually says. A correct addition cannot invalidate it.

- **(#R699) A set of separators is an inclusion list, and everything outside it is invisible.**
  The count half bound the number to the noun with a hand-written set — 「は を — – - : ： （ (」 —
  and that set, not the documents, decided what the rule could see. MEASURED: `docs/README.md` was
  shaped 「Edge Function の名簿（**N 本**の名前…）」 with N **one short** of the seventeen that
  exist, and the gate was green, because 「の」 had been deliberately kept **out** of the set
  (「… の 1 本」 is partitive). Restoring that N today still leaves the old needle green —
  `tests/process-doc-facts-claims-checks.test.mjs` #R699 ① carries the sentence verbatim and runs both needles over
  it, which is what makes this a fix rather than a restatement. (⚠ The sentence is **not** written
  out here: this document is inside the sweep, and a document that spells out the defect it
  describes reports itself as wrong — the self-hit `scripts/doc-facts.mjs`'s own header warns about.) Sentences outside the set were not judged wrong and not
  judged right: nobody looked at them, and the report said 「7 stated counts, all 17」 about the ones
  that happened to fit. Same shape as the window above, one level down — a property of the **needle**
  leaking out into the rule's coverage.
  The judgement moved to [`scripts/doc-claims.mjs`](../scripts/doc-claims.mjs), which asks the
  question the other way round: find every quantity carrying one of the subject's counters, then
  **walk the noun-modifier chain left** to see what it is counting. 「の名簿（17 本の名前」 reaches
  the subject through one noun; 「公開 relay 4 本」 stops at `relay` and is not ours. MEASURED over
  the same 44 documents: **7 claims → 9, with no false one**. The two sentences the old set existed
  to dodge still do not count — but they come back **classified and tallied** (`partitive`,
  `instance`) rather than unseen, which is the whole difference: a rule that reports only what it
  agreed with cannot tell 「nothing disagreed」 from 「nothing was looked at」.

What it still does not read, written down rather than papered over:

- **A bare English numeral that attaches to nothing.** `docs/SECURITY-ARCHITECTURE.md` §5 opens
  "There are twenty-eight Edge Functions, and this table used to list two." A statement of how many
  there are and a sentence of the document's own history sit in **one sentence**, and nothing
  structural separates them. It was tried at section scope and at paragraph scope and measured:
  widening far enough to catch the first turns the second into a failure. The counted Japanese
  quantities, where this repository's facts actually live, are complete.
- **A connector the walk does not know.** The link alphabet is still a hand-written set — but
  running off the end of it is now **visible**: a quantity that no other noun claimed, on a line
  that names the subject, comes back as `unlinked` and is checked like any other claim instead of
  joining the ~460 quantities in the documents that have nothing to do with the subject.

`tests/process-doc-facts-edge-counts-checks.test.mjs` (#R399) proves each half goes red, including that the `6.2` in a section heading is read
as an address and not as a quantity.

### ⚠ The same shape in the sibling rules — measured, and four claims were wrong

#R699 swept the other twelve rules that pull a number out of prose, over the same 44 documents.
Eight were complete. Five were not, and **four of the claims they could not see were wrong at that
moment**, with `check:docs` green:

| rule | saw | real candidates | true claims it could not see | what the needle was pinned to |
|---|---|---|---|---|
| `capability-count` | 10 | 13 | **3, all three stale** | the decoration around the counter, not the counter |
| `deep-tier-size` | 8 | 9 | **1, stale** | the English 「spec files」; the same fact in Japanese was outside the rule |
| `histb-count` | 8 | 30 | 22 (all correct today) | 「件の記録」/「records」 — **seven of the nine shipped languages cannot be reached** |
| `alerts` | 3 | 10 | 7 | one named sentence per number, in one named file |
| `csp` | 2 | 3 | 1 | a bare English numeral (the residual above) |

The `capability-count` misses were the reader-facing ones: `PRODUCT.md` told anyone reading it that
the search tool reaches a registry one dozen short of the 138 that exist, and `docs/FILES.md` was
further out still. A 「の」 between the number and the counter, and a missing pair of asterisks, were
the whole difference between a checked claim and an invisible one.

⚠ **But the general fix is NOT 「bind to the counter」, and `alerts` is where that was measured.**
「能力」「都市」「リング」「名前」 belong to one subject each — nothing else in this repository is
counted in them — so binding the number to the counter is exact, and that is what
`capability-count` now does. 「か国」 and 「フィード」 are not like that: sweeping every one of
them turned **fifty-nine true sentences into failures in a single run** — the radiation layer’s
countries, the internet-health layer’s countries, the news layer’s feeds, every one of them correct
and none of them about severe-weather alerts. A generic counter needs the **subject** reached as
well. So `alerts` binds the phrase that names the subject (「自前…フィード」,「MeteoAlarm の N か国」),
and what is left — prose that restates these counts with no subject beside the number — stays a
written residual rather than a sweep that cries wolf.

⚠ **And one needle captured a number it never compared.** `alerts` read
`(\d+) countries over (\w+) feeds` out of `README.md` and used only the first group, so the
spelled-out feed count beside it would have passed at **any** number of feeds. Seeing a claim and
judging it are two different things, and the distance between them here was one unused capture
group. `tests/process-doc-facts-claims-checks.test.mjs` #R699 ⑪ now walks every needle in that rule and requires
each group it takes to be read.

**Still open** (measured, not fixed): `histb-count` reaches only the English and Japanese
spellings, so the same two numbers stated on the seven other source pages — 「**1 411** записей …
**881** различная дата изменений」 and its siblings — are outside it, 22 claims against the 8 it
holds. All are correct today. ⚠ Its needle is also `(\d{2,5})\s*records`, which would read a
digit-grouped 「1,411 records」 as **411** (the #R689 shape); that is latent only because every
digit-grouped line happens to fall outside its line scope. Widening the rule and stripping the
separators have to happen in the same change.

### ⚠ Three more ways a rule can be silent, all of them measured

**A fact written into a pattern is a fact nobody is checking.** `capability-count`'s sixth
needle spelled the withdrawn count as a **literal** — 「撤去済み *1* を除く (N)」 — instead of
comparing it. #R590 raised the registry and reworded that sentence in the same commit, the
pattern stopped matching, and **four claims went unchecked from that moment**: `Architecture.md`
twice and `DECISIONS.md` twice, each stating that 137 capabilities are withdrawn when exactly
one is, while `docs/FILES.md` two files away still carried the reachable count of the round
 before (138 at the time, and wrong by then). The rule printed 「10 stated
size(s)」 and none of the four was among them. This is the `alerts` capture group one step
earlier: there a number was taken and never read; here it was never taken. Both halves of that
sentence are read and compared now, and `tests/process-doc-facts-claims-checks.test.mjs` #R699 ⑫ mutates the
sentence back to what shipped **and** forbids a count from returning to the pattern.

**A needle that matches nothing reports green.** `languages` required 「対応 UI 言語は」 with
half-width spaces around 「UI」; `Architecture.md` §2 writes it without them. **Zero matches
across all 44 documents**, stepped over by an `if (archN && …)`, so the rule that exists to hold
the language count to `js/locales/` had been checking nothing at all. Spacing around a Latin word
inside Japanese is a typographic choice a writer makes sentence by sentence, so it cannot be part
of the pattern. The silent skip was the other half: 「the 正本 does not state it」 and 「the 正本
states it correctly」 came out as the same green line, and §2 owns this number, so its absence is
now a failure — the way `edge-count` already demands the count of Architecture.md §6.2.

**And #R694 left half of its own lesson standing.** It removed the 260-character window from
`edge-shared`, but the sentence it criticised — a gate 「naming all eleven」 while proving nothing
about any document — could still be printed by a sweep that audited **nothing**, because that
`ok()` was unconditional. It counts the inventories it audited now, prints the count, and fails
at zero; three documents enumerate that directory and a session reads them to learn what it may
import.

### ⚠ Rules that do not say how many claims they saw

A rule whose green line carries no number cannot distinguish 「nothing disagreed」 from 「the sweep
reached nothing」 — the #R694 failure, which printed a roster of eleven while passing a document
that listed nine. `node scripts/doc-facts.mjs` (without `--check`) prints every rule's green line,
so the list is **read off the gate**, never kept by hand here.
`tests/process-doc-facts-claims-checks.test.mjs` #R699 ⑧ holds the half that a list cannot: every rule that can
`fail()` must also `ok()`, because `tests/process-doc-facts-sweep-checks.test.mjs` #R274 ① derives the roster of rules from the `ok()`
side alone, and `scan` and `sql-path` — which only ever failed — sat outside the one test whose
whole point is 「a rule that does not run cannot fail」. Deriving a universe from one of its two
sides is the same defect as the separator set above: the answer is bounded by where you looked.

## When the deep tier runs, against the gate that decides it (`scripts/doc-facts.mjs`)

`deep-tier-when` reads the trigger set off the `if:` on ci.yml's `browser-deep` job — no copy of it
lives anywhere else — and holds the prose to it from two sides.

| arm | what it does | why that side |
|---|---|---|
| **A** (negative) | sweeps every tracked file that mentions the nightly and fails on any that joins it straight to a push/merge trigger the gate does not have | the file list comes from `git grep`, because a hand-kept list of documents to scan is the defect itself (#R399) |
| **B** (positive) | requires the «Where it runs» paragraph above to answer for **every** event the workflow fires on — naming one it runs on, or negating one it does not | hand-name only the 正本, and put it on the side that goes **red when the sentence is absent** (#R399) |

Arm A is a needle and needles are incomplete: prose that puts a whole clause between the nightly and
the claim slips past it. Arm B is the half that cannot be phrased around, because it reads the gate
and demands an answer — that is why both exist. **Arm A is not line-based**: it strips comment
furniture and collapses each file to a single line before matching, because wrapped prose puts the
claim across two lines. That is not hypothetical — the hand-grep that opened #R407 missed
`tests/r337.spec.js` outright (`…run nightly and after` / `every merge…`), and the rule's very first
run found it.

`tests/process-doc-facts-deep-tier-when-checks.test.mjs` (#R407) proves each half goes red, by mutation: four prose sites reverted to the stale
wording (one of them wrapped), the gate itself gaining `push` and losing `schedule`, the 正本 going
silent **three** ways, and a sweep whose needle matches nothing — which must **fail**, because an
empty sweep otherwise passes everything.

⚠ The third silence is the one that caught a real bug in the rule while it was being written. The
first version took `.indexOf` of the anchor; when the test blanked the real paragraph, the rule
quietly latched onto a **second copy** further down this file and reported something else. A 正本
with two copies is not a 正本, so a duplicated anchor is now a failure of its own — the same
«answers for the file with its first hit» defect #R399 found in `.match()`.

### `--rule=<name>`, and why it exists

`node scripts/doc-facts.mjs --rule=deep-tier-when` narrows the report to one rule and skips any rule
that shells out for its facts. It is a **test affordance, never a narrower gate** — `npm run
check:docs` passes no `--rule`.

Mutation tests run this script once per mutation (in a private copy since mutation-tests-off-tree;
until then *while holding the tree lock*, since removed). MEASURED #R407: a full run is **11.0 s**, of which
`scripts/i18n-pair-audit.mjs` as a subprocess is **10.0 s** and every other rule together is under
one second. The first draft of `tests/process-doc-facts-deep-tier-when-checks.test.mjs` (#R407) did fifteen full runs, held the lock for over two
minutes, and **timed out `tests/process-doc-facts-edge-counts-checks.test.mjs` (#R399) and `tests/process-doc-facts-sweep-checks.test.mjs` (#R274) at their 180 s limit** — a new
round's test file made two older ones fail without touching them. With `--rule` the same mutation
costs ~1.3 s and the whole file is ~18 s.

⚠ A `--rule` name that matches nothing **exits 2**, because a typo would otherwise exit 0 and let
every mutation above prove nothing. `tests/process-doc-facts-deep-tier-when-checks.test.mjs` #R407 ⑥ asserts that, for the same reason the
rest of the file exists.

### Mutation tests break a private copy (`tests/helpers/scratch-tree.mjs`), never the checkout

A mutation test proves a gate fails by making a fact wrong, running the gate, and putting the fact
back. **It does that in a private copy of the checkout, and runs the gate from the copy:**

```js
import { scratchTree } from './helpers/scratch-tree.mjs';
const SCRATCH = scratchTree();             // one per test file, built on first use, removed at exit
const pre = SCRATCH.node('scripts/doc-facts.mjs', ['--check', '--rule=x']);   // green first, in the SAME copy
const r = SCRATCH.mutate([{ file: 'Architecture.md', text: broken }],
                         () => SCRATCH.node('scripts/doc-facts.mjs', ['--check', '--rule=x']));
```

- **Why a copy.** `node --test` runs test files in parallel. A fact broken in the working tree was
  visible to every other file reading the same tree; the tree lock (below, now removed) serialised the *writers* and
  nothing else. MEASURED 2026-09-30, one `npm test`: 10 red, none a product defect — six files died
  waiting 600/900 s for the lock, one was the lock's own breach (#R623), and three readers that took
  no lock tripped over a probe file that `tests/chronos-claims-checks.test.mjs` planted in `js/`
  for one gate run. In a copy nobody else can see, there is nothing to lock and nothing to wait for.
- **Why the gate needs no flag.** Every gate under `scripts/` derives its root from its own location
  (`dirname(import.meta.url)/..`), and so does every module it imports. `node <copy>/scripts/x.mjs`
  therefore reads the copy top to bottom — no root argument had to be added to any gate.
- **What the copy is.** The working tree as git sees it (`ls-files --cached --others
  --exclude-standard`), byte for byte, as **hard links** (≈1–6 s for ~4,000 files here, against ~8 s
  to copy 389 MB); its own `.git` whose index is this checkout's index, whose objects are this
  repository's (read-only, through `objects/info/alternates`), and whose HEAD / `origin/main` name the
  same commits (and a shallow clone's `shallow` file); `node_modules` and the `data-assets.json`
  datasets that are placed in this checkout. **Nothing gitignored** — no `dist/`, no `.perf/` — so
  «does this gate fail without the build» needs no renaming at all.
- ⚠⚠⚠ **Change the copy only through `SCRATCH.write / remove / rename / mutate`.** They unlink the
  name before writing; an `fs` write through a hard link writes *the checkout's* file.
  `mutate()` restores bytes, absence and the directories it had to create, even when the run throws
  or is async. Its paths are relative to the copy; an absolute or escaping path is refused.
- **The precondition is asked of the same copy** (`runGate(gate, { tree: SCRATCH })` in
  `tests/helpers/gate-precondition.mjs`), whose verdict then needs no lock: nobody else can write it.
- ⚠ **Name it `SCRATCH`.** A one-letter name was shadowed by a test's own `T` and failed as
  `T.path is not a function`.
- **Removal never follows a link.** Every link the copy makes is recorded in its private
  `.git/scratch-links` *before* it is made and unlinked first; a copy whose owning pid is gone is swept
  by the next one built ([[intmap-cleanup-through-junctions]] is why this is not left to `rmSync`).

**The rule that keeps it this way — `tree-writer`, in `check:static`** (`scripts/tree-writers.mjs`).
From the parse tree of every `.js/.mjs/.cjs` under `tests/`, it finds the `fs` calls that write
(`writeFileSync`, `rmSync`, `renameSync`, `copyFileSync`/`cpSync` destinations, `mkdirSync`, …, the
async and `fs.promises` forms) and asks where the destination comes from — through variables *by
scope*, through local helpers (what they return), and through helpers that write a parameter (judged
at the call site). A destination derived from `import.meta`, `__dirname`, `process.cwd()` or a relative
literal is **the checkout** and is refused; one derived from `scratchTree()` is refused too (hard
links); one derived from `os.tmpdir()` / `mkdtemp` / `$TMPDIR` is fine. Run on the tree before this
change it names exactly the 13 files and 59 call sites that wrote the checkout, and nothing else.
`tests/mutation-tests-off-tree-checks.test.mjs` holds the helper and the rule.

### The tree lock they used to share — removed (retire-gate-lock, 2026-10-01)

The mutation tests used to make a fact wrong **in the working tree** and serialise on one lock
(`tests/helpers/gate-lock.mjs`, now removed; a directory taken with `mkdir`). Once they moved into private copies
(above), the only file that still took the lock was the lock's own test, and that test's
fought-over case (#R623 ①) was a known ~2.7 % flake under concurrent load. **The lock and its test
are removed; nothing needs it.** What replaces it:

- **Nothing in the test run may write the checkout** — `tree-writer` in `check:static` (above)
  refuses the call, so there is no second writer to serialise against.
- **A precondition asked of a private copy** (`runGate(gate, { tree: SCRATCH })`) needs no witness:
  nobody else can write the copy.
- **A precondition asked of the shared tree** (`runGate(gate)`) has git as its witness, sampled
  *before and after* the gate inside `runGate` (never when the message is printed). A tree that
  **changed** during the run is reported as a writer caught in the act — never as the gate's own
  problem; an unchanged tree is **not** called proof, because a writer that mutates and restores
  inside the run is invisible to two samples, and the verdict names that case and says to ask a copy.
  `tests/gate-precondition-checks.test.mjs` holds those three facts, the last one evaluated on a real
  git repository whose gate writes a file that is removed before the verdict is read.

MEASURED 2026-10-01 on this machine, after removal: two `node --test` runs started at the same
instant in one checkout, each carrying mutation tests (see `dev-notes/2026-10-01-retire-gate-lock.md`
for the files, times and result) — both green, and the checkout's `git status` unchanged.

What the lock taught, kept because the shapes recur in anything shared between processes:

- ⚠⚠ **A lock path under `node_modules` is shared by every worktree on the machine.** It used to live
  at `<checkout>/node_modules/.intmap-tree-lock`, and `scripts/worktree.mjs` makes every worktree's
  `node_modules` a junction to the master copy's — so one checkout's waiter, running an older helper,
  deleted a lock a live process in another checkout was holding. Results on one unchanged tree moved
  12 → 8 → 4 → **0** → 8 → 10 across runs (#R403). ⚠ A single green run is not evidence against an
  intermittent red.
- ⚠⚠⚠ **"Could not read the owner" is not "the owner is dead".** The owner's pid was published with
  `writeFileSync` (`O_TRUNC`, *then* write), so a waiter could read `''`, take `Number('') = 0` as a
  dead pid and delete a live holder's lock: 13 of 480 handovers, 24 breaches in 320 holds (#R623).
  Publish by rename; treat unreadable as *not yet published*; reclaim by claiming (rename) before
  deleting.
- **Liveness is the pid, not the clock.** A legitimate holder under load exceeded any mtime timeout
  (208 s measured), and a heartbeat cannot fire while `execFileSync` blocks the event loop.
- **On Windows the `mkdir` race returns `EPERM`, not `EEXIST`** (a directory in pending-delete).
- ⚠⚠ **The diagnostic used to point the wrong way, and that cost more than the bug.** Sampling
  `git status` *after* a gate returned printed `(clean)` in exactly the case it existed to catch —
  the interfering write had been made and put back inside the run (CI run 34389623083). That is why
  `runGate` samples around the gate and `explain()` only renders what was captured.

⚠ **A local full-suite run is not a trustworthy instrument while other sessions are working.** Under
that contention it measures the machine, not the change — `tests/process-doc-facts-sweep-checks.test.mjs #R274 ③` was measured anywhere from
21 s to 380 s on one tree. Run the affected files together for a decisive local answer, and let CI,
which is isolated, measure the whole gate.

Two further defects in the lock surfaced when #R403 made acquisitions many and short. Both had been
there all along; neither was reachable while holds were few and long:

- **Liveness has to be the pid, not the clock.** The helper used to reclaim any lock whose mtime was
  older than a timeout. Under load a legitimate holder exceeds any such timeout — measured,
  `tests/process-doc-facts-edge-counts-checks.test.mjs #R399 ①` held it for 208 s — and the waiter then deletes a *live* holder's lock and starts
  writing the same files. That is exactly the two-writers-at-once the lock exists to prevent, and it
  surfaces as "the restore left the tree failing" in whichever file is unlucky, which reads exactly
  like a real regression. A heartbeat would not fix it: the callbacks run gates through
  `execFileSync`, so the event loop is blocked for the whole hold and no timer would fire. Asking
  the OS whether the holder still exists has neither problem, and never reclaims a live lock.
- **On Windows the acquire race returns `EPERM`, not `EEXIST`.** A `mkdir` issued while another
  process is removing that same directory hits it in a pending-delete state. The helper rethrew
  anything that was not `EEXIST`, so an ordinary race killed the test outright — measured as seven
  tests dying in milliseconds with `EPERM … mkdir`. A failure to take the lock is a failure to take
  the lock, whatever errno the platform picks for it.

⚠ **Check a restore by comparing bytes, not by running the gate again.** The byte comparison says
what "restored" means — this file, these bytes — while a green gate only says no rule noticed, and
it costs another gate run. Cheaper and stricter at once.

⚠ **Do not kill a suite mid-mutation.** The restore lives in a `finally`; killing the process skips
it and leaves the tree broken. Measured: an interrupted run left `tests/doc-facts-legal-pages-checks.test.mjs` (#R280)'s CSP probe in
`Architecture.md`, and the next `check:docs` failed on `csp` for a reason that had nothing to do
with the change being made.

## The Atlas capability audit (`scripts/atlas-capability-audit.mjs`)

`tests/atlas-cited-answers.spec.js` also uses its signed-in page to exercise confirmation with
scripted AI and job endpoints. It checks that the confirmation accepts a reader's click, sends at
most one job creation request, keeps the job card in the original answer, and carries the outcome
into the model's next request.

`scripts/atlas-catalog.mjs` asks one question — *is every dispatch case described to the planner?* —
and it is a good one; it found six working features the planner had never been shown. It is also the
only question anything was asking, and the diary is full of the others: an operation that ran and
changed nothing, a route computed and never drawn, a tool that quietly used the map centre, wiring
that was cancelled in the same millisecond it was created. Every one of those is a capability whose
**claim** and whose **observation** disagreed.

The audit asks twenty questions against `js/atlas-capabilities.js` — the one list of what IntMap can
do — and the source of the files that implement it:

| # | it fails when |
|---|---|
| 1 | a dispatch spelling belongs to no capability, or is shadowed by an earlier `case` and can never be entered |
| 2–3 | a capability has no executor, or writes something without both `observe()` and `verify()` |
| 4 | a capability that needs a target may take the map centre instead of asking |
| 5–6 | the planner is never told a capability exists — including one whose module has not loaded yet |
| 7 | a declared output is not something the verifier ever looks at |
| 8 | a button and a sentence reach different code, or an `IntMapOS.exec()` names a command nothing registers |
| 9–10 | the registry lists something unrunnable, or misses something implemented |
| 11–12 | two capabilities claim one spelling; a withdrawal has no reason, or has quietly ended |
| 13 | the nine languages do not reach the same capabilities, or a result message is missing from a locale |
| 14–15 | the catalogue is truncated, or a capability can disappear for being Nth in a list |
| 16–17 | a success is claimed on top of a swallowed error, or a promise is reported before it settles |
| 18 | a capability promises the map and is verified without looking at it |
| 19–20 | an operation that waits for input cannot be resumed; a state-dependent capability has nobody to ask |
| 24 | a capability's declared screen entry (`ui.at`) names an id, class or attribute that no page or non-Atlas `js/` file builds |

**The feature inventory** (`node scripts/feature-inventory.mjs`, `--md`, `--json`) reads the same entries and prints
one row per capability: whether a reader reaches it **without Atlas** (the entry's `ui`: a control, signed-in only,
none as measured on a date, or **unknown** when `ui` is absent — never counted as reachable), how many files under
`tests/` name its id, and production verification, which is **unknown** for every row because no per-capability
production record exists. Check 24 proves a declared control is *built*; whether a reader *sees* it is not measured.
`tests/feature-inventory-checks.test.mjs` hands each rule its defect.

```bash
node scripts/atlas-capability-audit.mjs            # the report, with the classification counts
node scripts/atlas-capability-audit.mjs --check    # the gate (npm test, CI)
node scripts/atlas-capability-audit.mjs --json     # machine-readable: registry + classification + checks
```

⚠ **A green gate nobody has seen go red is not evidence.** Every check takes its inputs as data, and
`tests/atlas-capabilities-checks.test.mjs` (#R318) feeds each one a fixture with the defect deliberately present and
asserts that it fails. A check that cannot be made to fail is deleted, not kept.

**A spelling reaches its run through the registry, and the checks ask it that way** (atlas-one-declaration).
The dispatch looks up `CAPS.dispatchName(a.type)` — each capability's column-1 spelling — among the capability
entries (below), so a check about an alias asks the resolver (`tests/helpers/dispatch-spelling.mjs`, or
`CAPS.dispatchName` where the test already holds a registry) instead of matching a `case '…': case '…':` run.
`alias-coverage` in the audit counts both directions: every case label belongs to a row, and every spelling
a row declares resolves to a live case. `tests/atlas-one-declaration-checks.test.mjs` holds the before of
that refactor as a photograph (`tests/fixtures/atlas-one-declaration-before.json`: the label runs, `_OVL`,
`OVL_OF` at 6dad1019) and RUNS the resolver, `updateWctx`, `_ovlOf`, `_ovlIds` over the shipped painters and
claims, and `SYS()` in two languages against it. `tests/helpers/lift-function.mjs` gained `liftLiteral` for
the `const NAME={…}` tables those checks evaluate.

**A layer is one declaration, and the list derived from them is checked as bytes** (layer-descriptor).
`tests/layer-descriptor-checks.test.mjs` compares everything `js/layer-manifest.js` hands its readers
(`scripts/lib/layer-derived.mjs`) with the photograph of the hand-kept list at 281e584c
(`tests/fixtures/layer-descriptor-before.json`) as one string; runs `scripts/layer-descriptors.mjs --check` (schema,
shelves, positions, index freshness, and every link against the registry that holds it); and, in a scratch copy,
adds ONE `js/layers/<id>.js` and asserts it reaches the shelf, the share set, the generated rows and the catalogue,
then breaks the declarations eight ways and asserts the gate names each.
⚠ **A gate that WRITES must unlink before it writes when it may run in a scratch copy.** The copy's files are
hard links into the checkout; `writeFileSync` on one writes the real file. Measured: the first run of that test's ③
wrote its probe layer into the real tree through `--write` (the index file it wrote then; the generated region of `js/layer-manifest.js` now). `scripts/layer-descriptors.mjs` unlinks
first now, and the test lists the index among the paths `mutate()` puts back.

**A row's implementation is its layer package, and what it draws is compared with the tree before the move**
(layer-packages). `tests/layer-manifest.spec.js` ⑥ ticks each packaged row, moves its opacity slider and unticks it
in a fresh context, and after each step reads every style layer and source the row added (paint, layout, tiles, its
place in the stack) and its legend — against `tests/fixtures/layer-packages-before.json`, the SAME evaluation run on
the tree before the implementation moved (`IM_LAYER_PACKAGES_CAPTURE=<file>` writes it outside the checkout; the
upstreams it needs are answered by the spec). `tests/layer-packages-checks.test.mjs` runs each package's factory with
a kit that refuses any name `packageKit()` does not provide, holds the one package path of toggleLayer /
setLayerOpacity, and mutates a scratch copy to show the gate (`scripts/layer-packages.mjs`) refuses a branch, a line, a
window assignment and a ledger that was not lowered. ⚠ **A check that lifts code out of `js/data-layers.js` lifts it
from the package once the row is packaged** — the factory is found by the parser (a brace matcher misreads the fire
probe's `/named '([^']+)'/`), and run in the same rig through toggleLayer's package path (`packageOf` from the
manifest, `loadPackage` answering with the lifted factory): `tests/stalled-fetch-and-surface-gauge-checks.test.mjs`,
`tests/layer-failure-state-checks.test.mjs`, `tests/unobserved-is-not-refused-checks.test.mjs` do this.

**A capability's code is its ENTRY, and a check reads the entry, not a `case`** (atlas-capability-modules).
There is no dispatch switch: each capability is one entry — `{ row, schema, run }` — in
`js/atlas-cap-<namespace>.js`, and the registry rows (copied into `js/atlas-capabilities.js` between its `GENERATED ROWS` markers), the dispatch
table and the schema table are derived from the entries (`js/atlas-caps.js`; what is generated is rewritten by
`node scripts/atlas-caps.mjs --write` and held by `check:capabilities`). A check that used to slice
`src.indexOf("case 'x':")` asks `tests/helpers/atlas-kernel.mjs` instead:

| You need | Write |
|---|---|
| does the dispatch have X | `capabilityEntry('x')` (a dispatch spelling or a capability id; `null` when there is none) |
| the body that used to be `case 'x':` | `capabilityEntry('x').run` (a shared run: the function the entry names) |
| …parsed | `runAst('x')` |
| its registry row / its schema, as source | `capabilityEntry('x').row` / `.schema` |
| the spellings that share one run (the old fall-through) | `dispatchRuns()` |
| «the kernel says X» anywhere | `kernelSource()` (js/atlas-console.js + every js/atlas-cap-*.js; never parse the join) |

A run reads the kernel through `K`, so a kernel `let` appears in a run as `K._name` — a check on such a spelling
says so. And a run is a function, so where a check can EVALUATE it, it should: `tests/atlas-capabilities-verdict-checks.test.mjs`
㉑ imports view.flyTo's run and calls it with a recording camera as its K, where it used to lift the case's text.
`tests/atlas-capability-modules-checks.test.mjs` holds the structure itself: one entry per row, the shipped dispatch
lifted and evaluated for every declared spelling, `K` neither short nor padded, and — on a scratch copy outside the
working tree — one new file becoming a capability in the registry, the dispatch and the schema table.

### 永続ジョブの GIS 成果物

`tests/atlas-job-continuation-smoke-checks.test.mjs` は、実際の runner とサーバ GIS をローカルで動かす。時計・ジョブの永続ストア・入力ファイルの取得を固定し、通常のスライス予算でリースを解放する。2 枠目が分割保存された地物を全件復元して処理し、ブラウザ側で同じ版・地物を 2 回読み戻せることと、破損した部分を検出することを確かめる。モデル要求・予約・課金は発生しない。

`tests/gis-result-handoff-checks.test.mjs` は背景で絞った出力を再度読み、`jobs.status` の成果物 ID から `work.job restore` と `map.drawDataset` を実行する。保存済み ID が再読で変わらず、描画の入口に元の座標が届き、復元したデータセットに出典が残ることを確認する。

`tests/atlas-result-integrity-checks.test.mjs` はブラウザの委譲、サーバーの実行枠をまたぐ委譲、ブラウザでの復元を同じ地物と集計に対して通す。通常は固定の回帰データを使い、`INTMAP_HANDOFF_NATURAL_EARTH` に参照版の GeoJSON を指定したときは、177 地物から 51 地物を抽出した集計も検証する。

`tests/atlas-cited-answers-checks.test.mjs` と `tests/goal-and-evidence-checks.test.mjs` は、数値が等しくても指標・単位・対象・時点が異なる場合と、同一 URL の複数版を読んだ場合を検証する。`tests/gis-chain-audit.spec.js` はブラウザで取り込んだベクタとラスターの取得元とハッシュを確認する。

### What Atlas can SEE, as distinct from what it can reach (`tests/atlas-capabilities-checks.test.mjs` (#R582))

Twenty questions above ask whether a capability is *reachable*. #R582 measured a different thing and
found it at zero: whether Atlas is shown that the capability **exists**, at the moment it decides what
kind of request it has. `SYS()` named eleven tools and represented the other hundred-odd with one
sentence on `find_capability` — the name of a door, and not one thing behind it. A model does not open
a door for something it has no reason to believe is there, so `sim.ballistic` (a real simulator with no
UI entry point anywhere in the product) was answered as if IntMap had no simulator at all.

Six checks, and the shape of each is deliberate:

| # | it fails when |
|---|---|
| 1 | the index Atlas is shown omits a capability the registry holds — the expectation is **derived from the registry**, never a list typed into the test |
| 2 | a withdrawn capability is advertised (the door would answer `FEATURE_WITHDRAWN`) |
| 3 | the number of simulators Atlas can see ≠ the number IntMap has — a **count**, not a spelling, because #R488 is what happens to checks that pin one |
| 4 | `SYS()` does not actually concatenate the index, or the index is not read from the registry — asked of the **syntax tree**, since a builder left defined and unwired still passes a grep |
| 5 | the index grows back into the 81,951-byte catalogue #R406 removed |
| 6 | `js/atlas-policy.js` gains or loses a clause, or its text names a weapon — the guard against answering the next refusal report with one more sentence (`CONSTITUTION.md` §5) |

Mutation-tested: unwiring the concatenation reddens ④; dropping one category from `index()` reddens ①③.

## Internal QA harnesses (classification)

IntMap exposes several self-diagnostic entry points. They are classified by what they
need, so CI only runs the safe ones:

| Harness | Type | In CI? | Why |
|---------|------|--------|-----|
| `IntMapAtlasQA.run()` | pure (fixtures + deterministic text/date math) | ✅ `test:qa` | no network, no AI, no auth |
| `IntMapRegionResolverTest.run()` | pure (geometry math) | ✅ `test:qa` | no network |
| `IntMapUIAudit.run()` | local DOM sweep | ✅ `test:qa` (informational) | deterministic after boot; not a strict pass/fail |
| `IntMapLayerAudit.run()` / `.check()` | needs a rendered map + tiles/feature-state | ❌ | hermetic CI blocks tiles, so paint-state is incomplete — would report false negatives |
| `IntMapDataHealth.check()` / `.probe()` | probes live external endpoints | ❌ | depends on GDELT / Overpass / Wikidata / GIBS / Open-Meteo being up |
| `IntMapRegionResolver.resolve()` (live) | needs the AI proxy + a signed-in user | ❌ | consumes AI quota; requires auth |

The last three are **not** run in CI because they need external network, rendered tiles,
or a signed-in session — running them would make the build flaky and could touch
production services. They remain available for manual diagnosis in the browser console.

## External-API-dependent tests

The hermetic suite (`npm test`) blocks **all** network except the two boot CDNs (unpkg,
jsDelivr), so it never calls GDELT / Overpass / Supabase / tile servers. A blocked
external request is expected and classified benign (`tests/helpers/network.js`); only an
error from IntMap's **own** code fails the build. This is what lets CI stay green when an
upstream data API is rate-limited or down.

The only test that talks to the real internet is the **production smoke** (`prod-smoke`),
which runs against the deployed URL from `ci.yml`'s `post-smoke` (after every publish from a green
`main` run), from `deploy.yml` (after a manual re-publish) and from
`rollback.yml` (after a rollback). It tolerates transient upstream failures via retries and the
same benign-error classification.

> ⚠ (#R382) It does **not** run on the uptime schedule, which this paragraph used to claim.
> `uptime.yml` is a single HTTP probe for the app shell; it has never invoked playwright. So the
> deployed site is checked by this suite **on a deploy and at no other time** — a red post-deploy
> smoke therefore blocks the next round rather than being noticed by a monitor first.

### `prod-smoke` does not cascade its skips (#R458)

`tests/prod-smoke.spec.js` is **not** `mode: 'serial'`, and that is deliberate. Serial mode does not
protect this file from a dead production site — `beforeAll` does, because it performs the navigation
and the boot wait and **throws**, which fails every test in the file with the real reason. What
serial mode did do was discard every verdict below the first red one: on run 32818517323 a single
assertion failed and the forecast axis, both #R398 checks and #R333's CORS contract reported
「did not run」, so that deploy shipped with four of its checks unasked.

Measured with a four-test probe under this config's `retries: 3` — `mode: 'serial'` re-ran the
tests *before* the failing one on all four attempts and never reached the ones after it; the default
runs only the failing test again and then continues. Tests in a file still run **in order, in one
worker** (`fullyParallel` is not set in `playwright.prod.config.js`), so the shared page and the
written order are unchanged.

### A claim the model hour cannot always carry (#R458)

The cyclone test asks three things of the two pixels it reads. Two are about one pixel each and are
always answerable. The third compares them — 「the eyewall pixel reads as faster than anything under
the eye, and the eye's as calmer than anything under the eyewall」 — and that one depends on the
**geometry of the storm at that hour**: each pixel legitimately stands for any speed inside the
±1.5 px patch under it (#R287), so when the two patches overlap as speed intervals, one colour is a
legal reading of both points and the comparison stops being a statement about the map.

So the pair of points is **chosen**: the storm finder's own two points whenever they separate,
otherwise the calmest and the strongest point on the same screen, ranked by the footprint bound the
claim itself names. If no pair separates, the test **prints why in m/s and withholds only that
third claim** — it is not a `test.skip`, and the two per-pixel verdicts still run. The decision is
`separablePair()` in `tests/helpers/wind-ramp.js`, and `tests/cyclone-smoke-checks.test.mjs` (#R458) puts it through
the overlap the deployed page cannot be made to reproduce on demand.

### The point the cyclone test calls "the eye" (#R460)

`prod-smoke` proves the weather raster is real by finding a storm in the live field and reading two
pixels: the eye and its wall. Since #R276 it swept the tropics for the strongest wind and then took
**the first point** of a ±1.5° box around it that was at or below 0.6 × peak, walking from the
south-west corner. A median 48 % of that box is below that line — up to 93 % — so the first hit is
the corner the walk starts at: MEASURED over the 145 forecast hours production was serving on
2026-08-25, that is exactly what came back in **94 of the 101 hours** that had an eye, a median
**222 km** from the storm, in a median **15.45 m/s** of ordinary trade wind.

The choice now lives in `tests/helpers/cyclone-eye.js`, which the page feeds a 31 × 31 lattice of
speeds and which answers with the calm point the strong wind encloses most deeply:

```
wall(p)       = the lowest, over all walks from p out of the box, of the highest speed on the walk
prominence(p) = wall(p) - speed(p)          — the eye is the calm point that maximises it
```

That is topographic prominence upside down. It adds **no constant**: "calm" is still #R276's
0.6 × peak, and `prominence > 0` is not a threshold but the difference between being inside a ring
and not — a point on the edge of the box can be left without the wind rising at all, which is
what the old answer always was. MEASURED with the same 145 hours, it lands a median **45 km** from
the peak at a median **5.24 m/s**, and #R276's gate answers identically in every one of them.

⚠ **Neither obvious repair works, and only measuring says so.** The minimum of the box agrees in 70
of 101 hours and is a whole storm wrong in the rest — after landfall the calmest air in the box is
inland behind the terrain, 223 km away at 2026-08-27T23:00Z. "The nearest calm point to the peak"
sits 30 km away but at a median 16.52 m/s, which is the inner edge of the eyewall.

`tests/cyclone-smoke-checks.test.mjs` (#R460) runs that decision over two recorded production lattices
(`tests/fixtures/r460-cyclone-boxes.json`) plus the fields the live page cannot be made to show —
a ring with a gap, a band with no ring at all, a hole in the field. Replacing the rule with the box
minimum turns 6 of its 9 checks red.

### 「visibly different colours」 is a claim about a reader, so it is measured in the reader's unit (#R487)

The cyclone test ends with a fourth claim, after the three above: the eye and its wall must not
only *be* different, a reader must be able to **see** that they are. Since #R276 that was asked of
the squared Euclidean distance between two sRGB triples, bounded at 30 units.

sRGB is a storage encoding, and distance in it does not order how different two colours look.
MEASURED on the shipped wind table (`js/wx-ecmwf.js`, resampled to 1,041 entries):

```
 4.7 m/s [77,143,131] vs 27.6 m/s [76,117,145]   RGB 29.5 → 「the same colour」   ΔE00 20.56
 9.0 m/s [53,160,53]  vs  9.6 m/s [83,162,54]    RGB 30.1 → 「far apart」         ΔE00  3.17
```

— the same order, backwards, by a factor of six and a half. It cost a deploy: run 33096001326
read the eye at `[75,145,155]` over 2.15…7.20 m/s and its wall at `[76,117,145]` over
26.20…27.86 m/s — **19.00 m/s apart**, every other assertion in the test green — and went red at
885 of the 900 it wanted. That pair is **ΔE00 14.22**. The map was right; the ruler was not.

This is the third time the same test has recorded this defect: #R276 追記 (「red − blue is not
monotone along this ramp」), #R382 (「distance-to-an-entry does not order speeds」), and this. Each
time the repair was to stop inventing the quantity and read it out of the thing the claim is about
— the field, in those two, and the **observer**, here. The claim is now CIEDE2000
(`tests/helpers/colour-difference.js`), and `tests/weather-wind-pixel-checks.test.mjs` (#R382) — which carried a second
copy of the same line — asks it the same way.

⚠ **The bound does not come from the ramp, on purpose.** 「further apart than the table's own finest
step」 is tempting because it writes no constant down, and it is worthless: reduce the ramp's
contrast and the step shrinks with it, so the bound follows the defect down and an unreadable map
clears it. `tests/weather-wind-pixel-checks.test.mjs` #R487 ⑤ builds exactly that map and watches the derived bound pass
it. The threshold is the observer's instead — ΔE00 is scaled so **1.0 is one just-noticeable
difference**, and above **2** is the band visible *at a glance*, which is how a map is read.

⚠ **A hand-written ΔE00 would be another invented quantity**, so ① of the same file puts the
implementation through the reference pairs CIE 142 / Sharma et al. publish — the data exists because
the three easy mistakes (the a* rescaling, the mean hue across the 0° wrap, the sign of the rotation
term) all yield a function that looks right on ordinary colours and is wrong on the deciding ones.

### Evaluating the weather engine instead of pinning its spelling (`tests/helpers/wx-ecmwf-page.mjs`)

`js/wx-ecmwf.js` decides which read wins when several arrive at once, and seven checks across five
rounds guarded that by matching its SOURCE TEXT — `/var mine = [^;]*\+\+seq;/`, `'seq !== mine'`,
`/if \(!ahead\) promote\(join\)/`. ⚠ **A correct change made all seven red at once.** The defect
they were meant to guard was in the placement of that very line: the ticket was taken at the CALL,
before `ready()`, while the join happened later — so a second request for THE SAME read overtook the
read it was about to join, and a model with no frames yet had nothing to fall back to. Moving the
ticket onto the read fixed it and changed every spelling. #R488's lesson again: a check that pins a
spelling can only guarantee that an implementation CONTINUES, not that it is right.

So the seven now **evaluate the shipped module** — browser and the Open-Meteo SDK stubbed, nothing
else — and measure the property each round actually cared about: that an overtaken read still
resolves with the frame it decoded rather than null, that it never reaches `ensureData`, that
`release()` frees only its own variable, that a read-ahead neither takes a ticket nor is killed by
one. `coldWxModel()` builds that page; the six files that need it share this one copy, because six
copies of one judgement is the thing `.agents/rules/no-ad-hoc-hardcoding.md` §2 exists to prevent.

⚠ **The page is deliberately the RICHER of the two that were written** — the one that also carries
what `js/waves.js` touches. A leaner stub is a second, more forgiving opinion about the same
browser, and #R552 measured what that costs: a fixture more capable than the shipped wiring cannot,
in principle, detect that the shipped wiring is broken.

### What only production can answer (#R333)

`prod-smoke` is also the only place that can catch **half a commit reaching production**. The
front end is published by pushing to `main` (`ci.yml` -> Pages, once that run is green); an Edge Function is published
only when someone runs `supabase functions deploy`. Nothing else compares the two.

#R318 shipped the `x-intmap-turn` request header on both sides of that line and only the front end
arrived, so every Atlas question failed the browser's CORS **preflight** — the POST was never sent
and `fetch()` rejected with a bare `Failed to fetch`, carrying no HTTP status to explain itself.
**Every check in this repository stayed green, correctly**: `js/` sent the header and
`supabase/functions/ai-proxy/index.ts` allowed it, so comparing the repo against itself reproduces
the green while Atlas is down.

The test reads the CORS contract each `index.ts` declares — resolving `_shared/relay-guard.js`'s
`corsFor(extra)` for the four functions that build theirs that way — and requires every declared
header to be present in the live `OPTIONS` response, for **every** function. It is deliberately
one-way: production allowing *more* than the current commit declares is a function deployed from a
branch that has not merged yet, which is normal while a parallel round is in flight.

The half that needs no network lives in `tests/r333-checks.test.mjs` (a header `js/` sends that no
function allows; the ambiguity guard; `_shared` never counted as a function), including an
assertion that the production-side test still exists — a check that deletes itself is
indistinguishable from one that passes.

## Bundled data whose upstream stopped maintaining a column (`tests/layer-world-heritage-checks.test.mjs` (#R567))

A snapshot of somebody else's dataset can be checked for shape — every index resolves, every
row has a name — and that is worth doing, but it cannot catch the failure that actually costs
something: a column upstream still publishes and no longer updates.

The World Heritage feed has one. Its `danger` column is empty for Palmyra, Sana'a, Kyiv and
Odesa, and its newest entry of any kind is `Y 2014`; a layer that read it would put a decade-old
snapshot on the map under a present-tense label. The status is therefore taken from Wikidata,
and **the test does not pin the count** — a pinned 52 goes red the next time the Committee
meets, which teaches everyone to update the number rather than to look. It asserts instead that
**at least one property was listed in danger after 2014**. A build that went back to the
abandoned column cannot satisfy that, whatever the count happens to be, because the column has
nothing newer in it. The property is structural; the number is free to move.

Two of the other seven are the same kind of question rather than a spelling:

- **«すべて» is measured, not asserted.** UNESCO publishes one coordinate per COMPONENT PART, so
  a build that read only the first of each row would produce exactly as many points as rows.
  The test requires more points than properties and at least one property drawn as several —
  neither of which names a number.
- **The category vocabulary must stay in the data.** `tests/layer-world-heritage-checks.test.mjs` #R567 ⑦ parses
  `js/beta-overlays.js` with acorn and requires every occurrence of a category name to be either
  a lookup-table key or a member of a translation tuple. A comparison, a filter or a paint ladder
  that spells one out is the #R515 shape — the layer would stop reading `whsDoc.categories`, and
  a category UNESCO adds would silently vanish from the map instead of appearing in grey.
  Verified by mutation: adding one `categories[i] === 'Cultural'` turns it red.

## Determinism

Tests are order-independent and repeatable: a fresh browser context per file (no leaked
`localStorage` / `IndexedDB`), a fixed **UTC** timezone and **en-US** locale, Service
Workers blocked, and a hermetic network. Nothing depends on the developer's clock,
language, or prior runs.

**…nor on the line endings the checkout produced.** Since 2026-10-02 (perf-measure-parity)
`.gitattributes` says `* text=auto eol=lf`, so a checkout writes every text file back as the
repository holds it — LF — on every machine, whatever `core.autocrlf` says; the extensions executed
or parsed on Linux (`*.sh`, `*.sql`, `*.mjs`, `*.yml`, `*.yaml`, `*.toml`) are forced `text eol=lf`
as before. ⚠ That is not a guarantee about a working tree: one checked out before that line keeps
its CRLF until git rewrites each file (git reads it as clean), and ten files were committed with CRLF
and stay so (`git ls-files --eol`). Before it, `js/`, `css/` and the HTML shells were left to
`core.autocrlf` — `true` on the Windows development machine — and came back with CRLF while CI read
them with LF. A
source-level check that asserts something about a file's **content** must therefore read the
content, not the bytes: use `readLF` / `sameText` from **`scripts/eol.mjs`**, never a bare
`readFileSync(p, 'utf8')` feeding a pattern that names a line break. Two checks did the latter
and were red on every local run and green in CI, which is worse than no check at all — a
failure list that is always red is a failure list nobody reads. `tests/shell-test-infra-checks.test.mjs` (#R283)
holds the rule, and it fails on **both** platforms if a raw byte read comes back.

⚠ **There is exactly one question where the carriage return is the subject, not noise in front of
it (#R718): «how many bytes is the reader handed?»** Codex stops reading `AGENTS.md` at
`project_doc_max_bytes` and counts the bytes the filesystem gave it, carriage returns included, so
`check:agents`' `doc-size` must not normalise — see the `doc-size` notes above for the measurement
and what it cost. It does not read the checkout's bytes either: `crlfBytes` in `scripts/eol.mjs`
returns the size of a fully-CRLF checkout, which is derived from the content and therefore the
same number on both platforms. **Normalise when the carriage return is noise in front of your
subject; count it when your subject is how many bytes the reader gets.**

⚠ **A tool that counts LINES asks a different question, and `lf()` is the wrong answer to it.**
`readLF`/`sameText` are for «do these two texts say the same thing»; a codemod that indexes its
own array with a parser's `loc.line` needs «which line is this», and that has one right answer:
ECMAScript's LineTerminatorSequence — `<LF>`, `<CR>`, `<CR><LF>`, `<LS>`, `<PS>` — which is the
set acorn advances `loc.line` on. Use **`splitLines` / `joinLines` from `scripts/eol.mjs`**, which
splits on exactly that set and carries each line's own terminator, so a rewritten file keeps the
endings it came with instead of being re-punctuated wholesale. Deciding one terminator for a whole
file (`src.includes('\r\n') ? '\r\n' : '\n'`) is what `scripts/i18n-dead-key-codemod.mjs` did, and
on a generated file with an LF header in front of a CRLF body it counted 6,272 lines where acorn
counted 6,286: a crash past the desync, and a silently wrong line read before it.
`tests/shell-i18n-audits-checks.test.mjs` (#R548) holds that rule and **evaluates** the scripts rather than reading
them, because the broken and the fixed spelling are nearly the same text.

**…nor on the prose around the code.** A source-level check that looks for a CALL must read
`codeOnly(src)` from **`scripts/code-only.mjs`**, never the raw file: every file that explains why
a call was added, removed, or built differently spells that call in its comment, so the pattern
answers «yes» to the explanation. This repository has paid for it nine times. The eighth was
`scripts/atlas-capability-audit.mjs`, which found `IntMapOS.exec()` in the sentence saying the
call had been withdrawn; the ninth was `tests/helpers/fn-cors.js`, which counted
`corsFor("x-intmap-channel")` plus one comment naming `corsFor()` as **two** CORS contracts and
turned five tests red on a function whose contract was unambiguous. The stripper leaves string
literals, template literals and regular expressions exactly as they are — a URL is not a comment —
and lives in ONE module so the tenth occurrence cannot be a new copy of it.
`tests/r345-checks.test.mjs` holds the rule and proves each clause with a fixture carrying the
defect, in both directions.

**The source-reading instruments — one of each.** (test-code-only-one) The tenth occurrence did
arrive as copies: 635 comment-stripping sites in 170 files under `tests/` and `scripts/`, most of
them the regex pair `r345` ⑧ shows deleting a call. They were copies because `codeOnly` answered
only one question; it now answers each of theirs as an option, and `npm run check:static`
(`comment-stripper`, above) finds a new copy by its shape.

| You need | Write |
|---|---|
| JS/TS code without comments (strings, templates, regexes untouched) | `codeOnly(src)` |
| …with every index and line number still pointing into the file | `codeOnly(src, { offsets: true })` |
| …and without the words inside string/template/regex literals either | `codeOnly(src, { literals: 'blank' })` |
| …decided by the grammar, not the scanner (throws if acorn cannot read it) | `codeOnly(src, { parser: 'acorn', literals: 'blank' })` |
| CSS (block comments only — `url(//cdn…)` and `calc(100% / 3)` are not comments or regexes) | `codeOnly(css, { lang: 'css' })` |
| HTML markup (`<!-- -->` only) | `codeOnly(html, { lang: 'html' })` |
| SQL (`--` and block comments, stopping at `'…'`) | `codeOnly(sql, { lang: 'sql' })` |
| An AST | `parseSource(src)` / `walkSource(src, visitors)` from `tests/helpers/ast.mjs` |
| Which functions a call in js/ can reach — by what its callee is BOUND to (scope, `import`, an object literal's property, an injected parameter), never by its spelling | `bindProgram(files).fnsOf(call)` from `tests/helpers/js-bindings.mjs` |

⚠ **Pick the `lang` from what the input IS, not from the helper's name.** Five files handed
`css/intmap.css` to a JS comment reader — four through a local copy, two through `codeOnly` itself;
the JS reading of CSS eats `//` inside `url()`, and the scanner treats a `/` after `%` or `(` as a
regex. ⚠ A wrapper named after the import is a
recursion: `function codeOnly(s) { return codeOnly(String(s)); }` blew the stack in one file during
this migration. Import it; don't wrap it under its own name.

**And ask the question through a door the OLD code can answer too.** A regression check earns its
name by failing on the code before the fix — but a check written entirely against a new API fails
on the old code because the API is missing, which proves nothing about the defect. The DEM tile
store (`tests/hazard-dem-tile-store-checks.test.mjs` (#R671)) had three defects that were all orderings — the trim ran
before the insert, the completion path never ran it, and nothing bounded how many requests were
outstanding — so the checks EXECUTE `js/map-readout.js`'s factory in a `vm` against a fake `Image`
the test fires by hand. Two of the measurements deliberately avoid the new statistics function:
how many `Image` objects the module constructed, and how many tiles still answer `demElevAt()`
after everything has landed. Both are questions the pre-fix module answers, and it answered **480
Images** and **480 of 480 still resident against a ceiling of 140** — the report's own numbers,
reproduced by the shipped code rather than by a model of it. A check that can only be run against
the fix is a description of the fix, not a test of the defect.

---

## Security testing

What each security check proves and how to add a case. The threat model itself is
[`SECURITY-ARCHITECTURE.md`](SECURITY-ARCHITECTURE.md); the DB harness is
[`DATABASE.md`](DATABASE.md#rls--permission-testing).
---

### Run everything

```bash
npm ci
npm test          # = static-checks  →  security-logic (node --test)  →  Playwright (browser)
```

The DB / RLS tests need Postgres and run in CI (`.github/workflows/db.yml`); locally they need
Docker + the Supabase CLI (`supabase db start && supabase db reset --local && supabase test db`).

### Run one layer

| Command | What it proves | Runtime |
|---|---|---|
| `npm run check:static` | no committed secrets, no SQL PII, workflows least-privilege, **every remote action SHA-pinned** (no exemption), valid JSON/YAML/JS/TS | Node only |
| `npm run test:security` (`node --test tests/security-logic.test.mjs`) | refresh-news is fail-closed / header-only / constant-time; ai-proxy needs a JWT + caps input + never logs secrets | Node only |
| `npx playwright test tests/security.spec.js` | XSS payloads stay **inert in a real browser**; `IntMapSafe.url` blocks bad schemes; i18n renders; CSP present | Chromium |
| `supabase test db` (or `db.yml` in CI) | RLS + privilege + the `feedback.rating` CHECK (pgTAP) | Postgres |
| CodeQL (`.github/workflows/security.yml`) | SAST for JS/TS (XSS, injection) → Security tab | CI |

---

### What each test file is

- **`scripts/static-checks.mjs`** — fast, dependency-light gate. Secret patterns (incl. a
  `service_role` JWT and provider keys), SQL-PII guard, destructive-migration detector,
  workflow permissions + **`action-pinning`** (EVERY remote `uses:` must be a full 40-hex SHA —
  there is no exemption; `actions/*` and `github/*` were exempt once, which is where all of this
  repo's actions live, so the rule ran on an empty set and passed by looking at nothing), what a
  step may carry into the runner (`npm-install-scripts` — every dependency install passes
  `--ignore-scripts`; `checkout-credentials` — every `actions/checkout` sets
  `persist-credentials: false`; both errors, over every workflow **and** composite action, judged on
  the parsed YAML by `scripts/workflow-hardening.mjs`), asset existence.
- **`tests/security-logic.test.mjs`** (`node:test`) — unit-tests the constant-time compare, then
  **reads the Edge-Function sources** and asserts their invariants so a future edit cannot
  silently reintroduce a fail-open guard, a URL-query secret, an unauthenticated ai-proxy, or
  an uncapped prompt/image. (No Deno runtime needed — this is the CI-friendly substitute.)
- **`tests/security.spec.js`** (Playwright) — loads the app, feeds the commission's exact XSS
  payloads through `IntMapSafe` **into the live DOM**, and asserts no script runs and no active
  `<img onerror>`/`<svg onload>`/`<script>` is created, in text **and** attribute contexts;
  checks scheme-blocking and i18n round-trip; checks the CSP meta.
- **`supabase/tests/03_security_test.sql`** (pgTAP) — the `feedback.rating` CHECK rejects the
  out-of-range DoS payload, `profiles_public` exposes no PII, public-read tables aren't
  anon-writable, `ai_usage` is RPC-only. (00/01/02 cover structure / the RLS matrix / the RPCs.)
- **`supabase/tests/07_r507_profiles_public_test.sql`** (pgTAP, #R507) — proves the public author
  card is a **table with RLS**, not a SECURITY DEFINER view: relkind `r`, RLS on, exactly one
  `SELECT USING (true)` policy, no INSERT/UPDATE/DELETE/**TRUNCATE** for anon or authenticated,
  a SECURITY DEFINER sync function with a pinned `search_path` and no client EXECUTE, and the
  sync proven end to end (backfill, rename, a `login_count` bump that must not disturb the card,
  a new signup, an account deletion). ⚠ **The older files could not have caught this**: they
  assert the projection (four columns, no `email`) and both roles can read it — all true of the
  defective view. This file asserts the mechanism.
- **`supabase/tests/08_relay_rate_limit_test.sql`** (pgTAP, #R801) — `relay_take` allows up to the
  capacity, refuses past it, refills after time passes (the row's `at` is moved into the past and the
  take repeated), and cannot be executed by anon or authenticated.
- **`supabase/tests/09_r801_security_audit_test.sql`** (pgTAP, #R801) — charge → settle → refund
  leaves the count and the row; two refunds of one unanswered turn decrement once; `settle_ai_turn`
  is service_role only; **no table in `public`** grants TRUNCATE / REFERENCES / TRIGGER to anon or
  authenticated (counted over `pg_class`, not over names); every SECURITY DEFINER function in
  `public` pins a `search_path` without `public` in it (counted over `pg_proc`); anon cannot file
  feedback or a bug report as an existing user and A cannot file as B; an author may update a post's
  body and `edited_at` but not `created_at`, `author_name` or `user_id`.
- **`supabase/tests/13_ai_usage_ledger_test.sql`** (pgTAP, ai-one-ledger) — the six cost columns exist
  on `ai_usage` and `ai_turns`; `record_ai_usage` adds two requests of one turn to both rows and never
  changes `count`; zero calls write nothing and negatives read as 0; an account not charged today gets
  a row with `count` 0; only service_role may call it. Its source-side pair is
  `tests/ai-one-ledger-checks.test.mjs`, which EVALUATES `ai-proxy` (usage normalisation, the
  Anthropic cache breakpoints, the ledger's doors, the bucket key; the area-monitor runner it also
  evaluated was removed).
- **`supabase/tests/31_security_audit_test.sql`** (pgTAP, security-audit) — a vote names its voter to nobody
  else (`anon` holds no SELECT on either vote table; a signed-in reader reads their own votes, not another's;
  no other SELECT policy is left); `vote_count` starts from the seeded votes, rises and falls with a vote, and
  only the counter writes it; the purges are definer / pinned / service_role only, and
  `purge_anonymous_reports` deletes signed-out reports older than 730 days and keeps the rest; each length
  guard refuses one character past its cap and accepts the cap; the production-only functions are hardened
  where they exist; a sign-up's public name is the provider's (clipped) or none, never the e-mail's local
  part, and no sign-up makes itself an admin. Its source-side pair is `tests/security-audit-db-checks.test.mjs`.
- **`tests/process-database-checks.test.mjs`** (`node --test`, #R507) — the source-side pair: the migrations
  end with `profiles_public` as a table, the drop of the old view is guarded on `relkind` so the
  migration stays re-runnable, only `SELECT` is ever granted, the PostgREST schema reload sits
  **outside** the transaction — and the class-level gate, that **any** view a migration leaves
  behind must set `security_invoker = true`, so this defect cannot be dug a second time.
- **`supabase/tests/05_r155_security_test.sql`** (pgTAP, #R155) — proves the profiles
  privilege-escalation is closed **grant-independently**: it RE-CREATES the production condition on
  CI (grants `authenticated` the blanket table-level `UPDATE` on `profiles`) and then asserts the
  `tg_profiles_guard_privcols` trigger still freezes `is_admin`/`is_pro`/`plan`/`email` while
  `display_name` stays editable; also asserts the least-privilege column/table grants, the no
  world-readable-profiles invariant, and the public-write length caps. (This is the case vanilla CI could not otherwise reproduce.)
- **`tests/auth-security-checks.test.mjs`** (`node --test`, #R155) — source regression guards over
  `index.html` + `admin.html`: passkeys wired, `delete-account` called with `confirm`, reset/
  change/logout-all present, HIBP k-anonymity sends only a 5-char prefix, GA `page_location`
  sanitized, admin CSP present + **no** public sign-up + re-auth gate, and **behavioural** XSS
  tests that `eval` the shipped `esc()`/`safeUrl()` and assert they neutralise payloads / reject
  `javascript:`+`data:` schemes. Plus UX guards (Köppen border-box, Atlas reply-language lock).

---

### Adding a case

- **New XSS sink?** Build the markup with the tag — ``const html=window.IntMapSafe.markup;`` then
  ``el.innerHTML=html`<a href="${u}">${name}</a>` `` — which escapes text and attribute values and
  passes the value that starts an href/src through `IntMapSafe.url`; a builder returns ``html`…` ``
  and goes into another ``html`…` `` (never `+`). Outside a template, route the value through
  `IntMapSafe.html()` (text/attr) or `IntMapSafe.html(IntMapSafe.url(v,{allowData}))` (href/src/style). Add its payload/context to
  `XSS_PAYLOADS` in `tests/security.spec.js` if it exercises a new context.
- **New Edge-Function auth rule?** Add an assertion to `tests/security-logic.test.mjs` (unit or a
  source regression guard).
- **New RLS / constraint?** Add to `supabase/tests/03_security_test.sql` using the existing
  pgTAP helpers (`throws_ok`/`lives_ok`/`ok`/`has_*_privilege`) — see 02 for the impersonation
  pattern (`set local role` + `request.jwt.claims`). Don't rewrite 00/01/02; add cases.

---

### The commission payload set (kept in sync with `tests/security.spec.js`)

```
<script>window.__xss = true</script>
<img src=x onerror="window.__xss = true">
<svg onload="window.__xss = true">
"><img src=x onerror=window.__xss=true>
</style><script>window.__xss=true</script>
x" onmouseover="window.__xss=true          (attribute breakout)
x' onmouseover='window.__xss=true          (single-quote breakout)
javascript:alert(1) · data:text/html,… · vbscript:… · java\tscript:…   (url() must return '')
```
Each must render as inert text; and 日本語 / Zürich / Москва / España / emoji / accents /
long place names must survive `html()` unchanged.

## レイヤーの状態・通知・整合器 — `tests/layer-failure-state-checks.test.mjs`（＋ `tests/heal-waits-for-inflight.spec.js` の 2 本目）

`js/layer-state.js`（描けなかったことを持つ唯一の持ち主）・`js/notify.js`（通知の唯一の実装）・
`js/data-layers.js` の整合器の契機を、**出荷するコードを評価して**確かめる（綴りは読まない）。
node の検査は 12 本: ① `classify` が共有の読み手の `reason` だけで failed / unobserved / 状態なしを分ける
② `inFlight(watch)` → `makeLayerState` で reject した要求が**残る**・新しい要求が勝つ・行の報告を成功が
上書きしない ③ 状態に入ったときに 1 回だけ告げ、`told` は黙る・`snapshot()` は素のデータ ④ 行とタイルの
pill（en+jp）と、箱の次の `change` で消えること（小さな偽の document で評価）⑤ region の 2 声が最初の文より
前から在る・表示中の同じ文は書き直さない（live region への書き込みを数える）・要素は 1 つ・時計は 1 つ
⑥ `aiToast`・`satToast`・`js/navigation.js` の `toast`・`majorToast` を出荷ファイルから持ち上げて実行し、全部が
region に届く ⑦ `everyTick` の鍵に整合器が無い・`auditBy` は当たり 1 回の箱にだけ 1 回見直しを仕掛ける・
`_coalesce` は束の最初を即座に、以後は間隔に 1 回、静かなら 0 回 ⑧ 衛星の凡例は取得中でも描いた数を出す
⑨ 雨雲レーダーの失敗の腕は読みの error そのものを `told` で持ち主へ渡し、トーストは 1 回。
ブラウザでは新しい spec ファイルを作らず、同じ要求の反対側を見ている `tests/heal-waits-for-inflight.spec.js` に
1 本足した（`npm run check:testbudget` の天井——全体 86.0 分——に余白が無く、新しいファイルは未計測の p75 で
core と全体の両方に課金される）: RainViewer の索引を 503 にして、行と**サイドバーのタイル**に pill が見え、持ち主が
`{failed, http, 503}` を持ち、region が 1 回だけ告げ、次の ON で pill が消える。
「何も触らない地図では整合器が走らない」はブラウザで 1 回測って記録した（`dev-notes/2026-09-30-layer-failure-state.md`
§2）。常設の検査は node の ⑦（`everyTick` に整合器の鍵が無い・見直しは当たり 1 回の箱だけ・静かなら 0 回）。

**二時点比較とタイムラプス**（`dev-notes/2026-10-01-time-compare-lapse.md`）も同じ前例に従い、ブラウザの検査は新しい
spec ファイルではなく `tests/smoke.spec.js` の末尾の 2 本（time-compare-lapse ①②）に入れた——比較窓 1914 とメイン 1960 が
別々の記録の国境を描くこと、窓にも年代の規則（滅んだ政体の名前を外す）が効くこと、`ct=` のハッシュ遷移で窓の時刻が戻ること、
ラプスが 1 年 1 コマで飛ばさず進みケッペンが 1901 年に描き始めること。共有ページなので各検査は時計・窓・箱・パネルを戻し、
ハッシュ遷移の復元は `js/map-ui.js` の自分の時計が走り終えるまで待つ（待たないと次の検査の箱を外す——実測）。
node の半分は `tests/time-compare-lapse-checks.test.mjs`（2 つの時計・`onMap`・窓の全層の宣言・ラプスの刻みと停止・`timeView` の判定）。

## 企業アトラスの門 - `npm run check:companies`

`scripts/companies-audit.mjs`。**他の `check:*` が source を読むのに対し、これは出荷される
`data/companies/` のバイトを読む**——「builder は出典の無い値を落とす」はコードについての主張で、
読者が見るのはファイルだから。検査は 20 本で、番号は [`COMPANIES.md`](COMPANIES.md) §7 と同じ。

実データを作っている最中に、この門が実際に捕まえた形が 2 つある:

- **通貨も年度も持たない金額**（Wikidata には単位が通貨でない時価総額と、P585 を持たない売上がある）
- **座標 `0,0`**——「値が無い」をギニア湾の一点として書いたもの

`--report` は指示書 §14 の形のカバレッジ表を出す（`--all` で全社）。
回帰は `tests/news-companies-checks.test.mjs` (#R354)。

## 時限式の fixture — `tests/shell-test-infra-checks.test.mjs` (#R700)

**nightly の deep tier が 1 日で 5 本（#R402/#R405/#R416/#R435/#R455）を落とし、5 本とも製品の
退行ではなかった。** どれも route で差し替えたニュースの行に `2026-08-24` という**絶対時刻**を
書いており、`js/app-body.js` の `computeFilteredNews()` は `NEWS_MAX_AGE_MS` より古い項目を一覧
から落とす——つまり **fixture は書かれた日から 3 日で期限切れになる**。実測は
「読み込みは成功していて、落としているのは鮮度フィルタ」（`loadedEventCount:1 /
visibleEventCount:0`）。同じ日に落ちた 10 件のうち残り 5 件も、数を綴りで固定した検査
（`@2x.png$` に API キーの query が付いた・`#map` が 23 px 縮んだ・段の名前が #R673 で改まった）
で、**どれも製品のほうが正しかった**。

⚠ **日付を新しい日付に書き換えるのは、同じ時限装置を巻き直すだけである。** 時刻は実行時の
時計から作る:

```js
const AGO = (mins) => new Date(Date.now() - mins * 60e3).toISOString();
```

検査は 3 本。

| # | 何を見るか | 門か |
|---|---|---|
| ① | ② が母集合を決めるのに使う `.news-item` が、まだ製品が描く行であること（`js/`・`css/` に訊く。死んだ綴りは母集合を黙って空にする・#R488） | 門 |
| ② | **ニュースの経路を route で差し替え、かつ鮮度で切られた後の一覧を測っている** spec は、時刻を `Date.now()` から作る | 門 |
| ③ | 「いつ走らせるかで意味が変わる絶対時刻」を持つ test ファイルの**観測を印字する**（製品自身の窓は `js/app-body.js` から読む。72 という数は検査に書かない） | 観測 |

⚠ **③ を門にしていないのは、その日付が鮮度で切られる経路に渡っているかを静的に決められない
から。** 実測でも `tests/r386.spec.js` は同じ 18 日前の fixture を持ったまま緑で、そこは切り口が
結果を決めていない。決められないことを決めたふりをするより印字する——「見つけたものを 1 件ずつ
許す表」を書かないためでもある（`.agents/rules/no-ad-hoc-hardcoding.md` §1）。② の母集合は
`tests/` を走査して発見し、一覧を手で持たない。

⚠⚠ **そして、これが 3 ラウンド誰にも見えなかった理由。** deep tier の spec を読む者は
**nightly しかいない**（何がそれを走らせるかの正本は上の «Where it runs»）。deep にしか居る
spec は、壊れても手元の `npm test` にも PR の CI にも出てこないので、**腐ってから気づかれる
までが一晩ではなく数週間**になる。3-D・Cesium・物理・シミュレータ・そして deep に置いた
検査を触ったら、`npm run test:deep` を自分で走らせる。

### Chronos の収録と精度

`tests/history-cities-checks.test.mjs` (#R711) は実際の歴史都市名モジュールと出荷データを
使い、近隣の町名が都市全体の名称を置き換えないことを照会・ポップアップ解決・描画式で検証する。
正しい町域の旧名は保持する。生成時の対応キーも出典の名称証拠と照合する。

`tests/history-era-display-checks.test.mjs` (#R711) は出荷するラベル定義を実行し、国名・地方区分名が
拡大側のズーム上限だけで消えないことと、通常の衝突判定が保持されることを検証する。
これは常に全名称が画面に収まるという検査ではない。実画面の再現結果は開発記録に記載する。

`tests/history-boundary-precision-checks.test.mjs` (#R711) は、出典と異なる補正形状を詳細線で上書きしないこと、
島と穴の保持、表示範囲による取得、読込失敗時の元の線の維持を検査する。
同梱詳細データは `scripts/build-border-detail.mjs --check` で、形状指紋・内容ハッシュ・
座標範囲・断片の境界箱・出典relation ID・件数と容量・余分なファイルをオフライン検査する。
容量は配信するLF改行に正規化して測り、Windowsのcheckout変換をデータ増加と混同しない。
`tests/history-boundary-precision-checks.test.mjs` (#R711) はLFとCRLFの両方、および不正な容量記録を検査する。
キャッシュ原典がある環境では同生成器の `--check-source` で各島・穴との対応も照合する。
合計リング数の一致だけでは、失われた穴を別の増えた穴が相殺できるため十分ではない。
`tests/shell-map-labels-checks.test.mjs` (#R711) は実際の国境モジュールを実行し、
詳細線到着時に線が再設定され、現在の領域や日付が変わらないことを測る。
`tests/history-era-borders-checks.test.mjs` (#R700) は、切替日前後の描画座標がその日に有効な
原典レコードと一致することを検査する。密度と辺長中央値の変化率が一致することは要求しない。

`tests/history-places-checks.test.mjs` (#R709) は、Pleiades の固定した出典記録を生成器の
`compile()` で実際に変換し、配信する `data/hist-places.json` と完全一致することを測る。
既存の都市名変更との出典ID重複、権利・集落型・座標・名称期間の条件、原綴り・転写・言語コード・
疑問符の保持も検査する。Runtime を評価して実データの年代別表示、1 BCE と天文年 0 の対応、
都市ラベルからの表示・縮尺・配色の継承、スタイル再読込、余分な書換えの不在、カードの出典と
精度表記、共有リーダーの登録解除、取得中断後の遅延応答の拒否を検証する。
この Node テストは `npm test` の通常の探索で実行されるため、新しい `check:*` ゲートは設けない。
手動の再生成確認は `node scripts/build-hist-places.mjs --check`。出典の期間や代表点を正しく運ぶ検査であり、
古代の創建・廃絶年や実際の遺跡位置の正しさを保証する検査ではない。

`tests/history-places-checks.test.mjs` (#R712) は、現代名がある歴史地点も取り込み、
適格な全出典IDが都市名変更・独立地点のどちらか一方へ届くことを検査する。
`tests/history-boundary-precision-checks.test.mjs` (#R712) は、行政詳細線の部分再生成で国境の
索引・容量・参照中の断片を保持し、精度や出典条件が異なる索引の混在を拒否することを検査する。
`tests/history-cities-checks.test.mjs` (#R712) は、HTTP・ネットワーク・JSON・空記録の
取得失敗後の復旧、並行取得の共有、成功キャッシュ、再描画からの再入を実行して検査する。
`tests/ohm-rings-checks.test.mjs` (#R712) は、凹形の本土と島・真正な穴・穴の中の島・
出典の内外役割を検証する。`tests/history-admin-build-checks.test.mjs` (#R712) は、原典再現と
座標多重集合を条件とする再分類、補正済み形状の保持、外環消失時に穴を陸地化しないことを測る。

`tests/chronos-claims-checks.test.mjs` (#R717) は、**歴史地図が読者に何を主張しているか**を 4 本で測る。
① **散文の規則が `js/` と `scripts/` に届いていること**——`js/` に間違った枚数を**書いて**
`--rule=chronos-sheets` を走らせ、**落第すること**と、**落第の理由がその主張であること**を要求する
（母集合が縮んだ日にこの 1 本だけが赤くなる）。数詞は**数字と英語の語の両方**で植える——正本は
「Fifty-four frames」と語で書くので、数字だけの針ではその文が見えない。
② `data/hist-cities.json` の span が、**自分の実証ビットが否定している言語で名前を主張していない**こと。
そして `js/hist-cities.js` が**欄の無い言語を `en` へ退かせ続けている**こと——この 1 行が無くなると
9 人中 8 人の読者に空のラベルが出るのに、`check:histcities` は**記録とビルドが一致したまま**なので緑になる。
③ `data/` を走査し、**`src` を top-level に持つ束はすべてその中でライセンスを名乗る**こと。
④ **1885/1886 の継ぎ目**（主権国家の記録と OHM の記録の交代で政体が 3 割落ちること）について
`Architecture.md` が述べる数を、**両方の束から導き直して**照合する。⚠ **数は検査の中に書いていない**。

`tests/history-era-names-checks.test.mjs` (#R714) は、**一致が争点ではない**ことを測る。`score()` を
評価して、空間・時間・綴りのすべてが完全に一致する候補でも、種類が地図の描くものでなければ
`not-a-place` として拒まれることを要求し、`decide()` で同点の解消も測る。さらに**広い根
（landform / body of water）が宣言されていないこと**と、**その根が消したはずの島嶼国家の行が
出荷物に実在すること**を測る。川 1 本の名前を一覧で直す検査ではない。

`tests/history-era-names-checks.test.mjs` (#R713) は、**同じ問いを 1 つのストアにしか出していなかった 2 か所**を測る。
① OHM の集落掃引について、`coordOf()` を**実際に評価して**どの element 種別から座標を取り出せるかを決め、
取り出せる種別が `OHM_PLACE_KINDS`（掃引が訊く種別）に入っていることを要求する。綴りの一致ではなく
両側からの計測なので、クエリと受け側が片方だけ編集されても落ちる。`place` の絞り込みが
コメントを除いて 1 か所にしか書かれていないことも測る。
② `resolveArticles()` を評価し、正規化とリダイレクトの**連鎖**（1 段だけ辿ると別の名前が無言で
未回答になる）・循環で停止すること・曖昧さ回避ページと不在ページを記事として採らないこと・
API の区切り文字（`|` `#`）を含む名前を**別のページへの問いに変えず**に飛ばすことを検査する。
さらに `data/histnames.json` の `lanes` 集計が、文書自身の `byName` / `byQid` の行数と一致することを
**両側とも出荷バイトから導いて**測る（検査の中に書いた数は検査されている数ではない）。
これは**名前が届く割合の検査であって、歴史的な名称そのものの正しさの証明ではない**。

`tests/history-click-ownership-checks.test.mjs` (#R709) は、GeoEngine の排他的所有者と説明用 fallback の
区別、歴史地名を背景面が塞がないこと、共有した出典リーダーのクリック経路を実行して検査する。
個別の歴史地名を例外一覧へ加える検査ではなく、同じ登録経路を使う次の地物にも適用される規則を測る。

`tests/r705-chronos-*-checks.test.mjs` は同名別都市の地点判定、OHM終了日の排他判定・2桁年・日付精度保持、境界の出典精度が形状から線へ渡ること、歴史背景と現在背景の切替を実行して検証する。年別スナップショットの精度分類は歴史的正しさの証明ではなく出典属性の保持を測る。

`tests/r707-chronos-*-checks.test.mjs` は、名前の無い形のクリック（譲る条件と、カードが述べるのが
上流の語だけであること）・ラベルのアンカー（既存の点が 1 度も動かないこと、離れた大きな領土にだけ
点が増えること）・区分ラベルの衝突順位・上流の集合との差分を測る。⚠ **どれも出荷したモジュールを
出荷した束の上で<b>評価</b>する**（#R505）。⚠ **規則を書き写さない**——下限や間隔を計算し直す検査は
同じ判断を 2 か所に置くことになり（#R536）、どちらが何を言っても一致してしまう。国名の綴りも
固定しない（#R488）。代わりに測るのは、**記録そのものが「離れた巨大な領土」を持つ状況が実在すること**と、
そのときに点が増えること。

### `tests/r740-*-checks.test.mjs` (#R740)

14 本。**Atlas に渡した「できること」と、IntMap が実際にできることが一致しているか**を測る。
どれも**出荷しているテキストを lift して実行する**（#R505）——本番で観測した文字列が、旧いコードに
対して同じ実行をしたときに再現することまで確かめてある。

- `r740-atlas-metrics-checks` — 実装の `METRICS` / `XMET` / `VMET` / `XVMET` / `_metSpec` を**そのまま
  評価**し、**すべての指標について id と 5 言語のラベルが自分の鍵に戻る**こと。`drawChoro` / `ratio` /
  `relate` / `rows` の本体に `METRICS[` が残っていないこと。「不明な指標」の文言が**1 か所**にしかなく、
  そこが**数え上げた有効鍵を必ず添える**こと。そして `makeAtlasCatalogText()` を実際に呼び、
  渡した一覧が本文に出ることと、**手書きの鍵一覧が本文のどこにも無い**こと。
- `r740-query-refusal-checks` — クエリエンジンを実ロードし USGS の応答だけ差し替えて、
  `magnitude` と `マグニチュード` が `mag` に当たること、`wobble` は**拒否され実在の列 id が返る**こと、
  `time >= '2026-09-10'` が**その日 04:00 の行を残す**こと（辞書順比較なら落ちる）、
  **結合先の条件**も同じ拒否になること（そのとき `table` は FROM の表ではなく条件が属する表）、
  結果表が `width:auto; min-width:100%` で `#`/`Name` が折り返さないこと。
- `r740-atlas-button-names-checks` — 出荷している `_uiNameSweep` を lift し、**ここで組んだ DOM に対して
  実行**する。自分の `title` を持つボタンはその名前を保ち、**× そのもの**のボタンだけが `close: …` になり、
  アイコンだけのボタンは**名前を与えられない**こと。⚠ 誤った名前は名前が無いことより悪い
  （Atlas は `aria-label` を handle にして UI を引く）。

`tests/atlas-capabilities-verdict-checks.test.mjs` (#R740) は、**成功した仕事を「何も起きなかった」と報告しないこと**を
測る（#R740 §5b）。出荷している `makeAtlasCapabilities()` からレジストリを作り、`observe` / `verify` を
**実際に評価する**——同じ到達圏を描き直しても `not_rendered` にならないこと、空なら今までどおり
`not_rendered` であること、カメラが既に名指された視界になっているなら失敗ではないコードで完了すること、
そして**行き先が申告されていないときは推測せず** `no_change` のままであること。
⚠ 汎用の `paint` verifier が従来どおりであることも同じファイルが測る（到達圏だけが別扱いであることを固定する）。

`tests/layer-legends-checks.test.mjs` (#R740) は、`placeLegends()`（配置そのもの。`tileLegends()` は次のフレームへの依頼）を lift して**組んだ DOM に対して実行**し、
本番で観測した構成（容器 900px・高さ 106/337/303/252 の 4 枚）で**どの凡例も容器の外に出ず、どの 2 枚も
重ならない**ことを測る。1〜2 枚のときは従来どおり左端の 1 列に積まれること、`data-dragged` の凡例が
1 バイトも動かされないことも同じファイルが測る。

`tests/legend-layout-frame-checks.test.mjs` は、凡例の積み直しが**依頼であって 1 フレームに 1 回**であることを、
出荷している `tileLegends`・`_legRun`・`placeLegends`・`discoverLegends`・`watchLegendSize` を lift して評価する。
① 同じフレームの 50 回の依頼が 1 回の配置になり、依頼はその場で何も配置せず何も返さない（配置中の依頼は次のフレームへ）
② 偽のページ（凡例 6 枚）に 50 回頼んでも、1 フレームで各凡例を 1 回だけ測って置く
③ 大きさの監視は、配置が読んだ大きさと一致する報告では何も頼まず、変わった報告・比べられない報告では 1 回頼む
④ 母集合はページの生きた集合から取り（`querySelectorAll` を呼ばない）、後から足された箱も拾う
⑤ `js/` のどの呼び出し元も依頼の戻り値を使っていない
⑥ 容器の右端で止めた幅 `auto` の凡例が数回で落ち着く（右端で留める前は 1 回ごとに 8px 這っていった）。

`tests/atlas-agent-repeat-checks.test.mjs` (#R741) は、**出荷しているモジュールを実際に動かして**
① 指標の名前の**一意な一部**がその指標に解決すること（`life` → `lifeExp`）と、2 つ以上に当たる語は
解決しないこと、② **拒否された呼びを同じ引数で出し直す手が `maxRepeatSteps` に数えられる**こと、
③ 違う引数を含む手は 1 つも数えられないこと（取り上げていないこと）を測る。
ループは本物の `runTurn()` に「常に拒否する能力」を渡して回す。

### `tests/process-agent-context-checks.test.mjs` (#R762)

**撤去した機構が戻っていないこと**を測る。#R762 は ChatGPT の発話を GitHub issue #225 経由で
エージェントのやることリストに変える経路（`handoff.mjs` / `handoff-inbox.mjs` / `GPT-HANDOFF/`）を
外した。撤去はまとめて元に戻るのではなく、**参照 1 本ずつ戻ってくる**——だから測るのは
ファイル名の一覧ではなく、**エージェントに読ませる面がこの経路を名指していないか**である。

- ① 経路が持っていた 7 ファイルが存在しないこと
- ② **追跡された指示の面**（md/mjs/js/json/toml/yml/cmd/ps1）に、この経路の綴りが 1 行も無いこと。
  `git grep` で走査する（全ファイルを読むと 71 秒、`git grep` なら 1.9 秒）。⚠ `DEV-NOTES.md` と
  `DEV-NOTES-ARCHIVE.md` は母集合から外す——**ラウンド記録は「当時そうだった」を述べ続けるのが仕事**
- ③ **針が実際に当たること**。② が緑でも、針が何にも当たらないなら測っていない。#R762 が実際に
  削除した行（`@.agents/rules/gpt-handoff.md`・deny 規則・`INTMAP_HANDOFF_STATE_DIR` など）を
  針に食わせる。⚠ 針は `NEEDLE_SRC` **1 か所**から `git grep` と `RegExp` の両方が取る
  （2 つ書けば同じ規則の 2 実装になり、両方が同じだけ間違っていれば緑になる）
- ④ `scripts/codex-setup.mjs` の `OUTSIDE_ROOTS` が 2 件であること（handoff のカーソル置き場が
  3 件目だった）。散文が「四つが追随する」と述べたままになっていないこと

### `tests/atlas-gis-checks.test.mjs` (#R759)

**取得 → 演算 → 説明が 1 本に通っていること**を、本物の `js/gis-*.js` を動かして測る
（`tests/geo-gis-ops-checks.test.mjs` (#R743) と同じ boot に `js/gis-raster.js` と `js/gis-expr.js` を足したもの。
地図は**何を訊かれたかを記録する** stub で、返す記録は本物のレジストリが作る）。

- ① **取得条件の一覧が 2 つ無いこと**——`js/gis-atlas.js` は `acquireFields()` を呼び、欄名を並べた
  配列リテラルを自分で持たない（`sample` の 3 欄と `kind` の 2 語だけが例外で、それも形で許す）。
  知らない欄は名前で断り、**拒否が語彙を運ぶ**
- ② 条件が**レイヤーの扉まで実際に届く**こと。述べなければ空の要求のままであること（カメラの箱を
  この層が発明しない）。窓を `acquire` と `sample` に**別々に**書いたら断ること
- ③ `op` を述べない依頼が取得になり、`coverage` の全欄と `next` が呼び手に届くこと。op を走らせた
  ときも、その途中で取得したものが答えに載ること
- ④⑤ **coverage の継承**——最も弱いものが残り、どの入力の判定かを述べること。⚠ **述べていない入力が
  あるときに `all` と述べないこと**、どの入力も述べていなければ coverage を作らないこと
- ⑥ 読者が宣言した**単位が演算の出力にも残る**こと（著者は `inherited` に変わり、`unitFrom` が
  出どころを持つ）。出力に無い列について述べられた単位が**列を発明しない**こと
- ⑦ **2 つの格子の差が、どちらか一方の時点にならない**こと——違えば両方を含む区間、片方が
  述べていなければ `null`（隣の行から代入しない）、同じならそのまま
- ⑧ `datasetRow()` が coverage を**投影**すること（明日足された欄がその日のうちに planner へ届く）
- ⑨⑩ 宣言と実装の一致——`data.gis` の schema が `op` を要求せず `acquire` を宣言していること、
  planner が読む目録が `acquire` / `coverage` / `cursor` を述べていること
- ⑪ **供給元になれると述べた行の数**（`js/map-ui.js` の `holds()`）。増減したら DEV-NOTES #R759 の
  監査をやり直させるための計器であって、数そのものが方針ではない
- ⑫ **時点の宣言が冪等**であること——`declareTime` が自分で作ったミリ秒を読み直せず、時点を述べた
  格子を処理するたびに時点が消えていた（誰にも告げられずに）

### `tests/atlas-console-eval-checks.test.mjs` (#R775)

**本番で Atlas に 55 問投げて見つけた、全門が緑のまま出荷されていた 6 つ**を固定する。
⚠ 測っているのは「直したか」ではなく「**その欠陥を生んだ構造が残っていないか**」。

- ① **「どの行が国か」を訊く述語が 1 つ**であり、`countryStats` を**指標を読んで周回する全部**がそれを訊くこと。
  母集団は**発見する**（関数名の一覧を手で並べない）。⚠ **属領を落とさない**こと——Bermuda も
  French Southern and Antarctic Lands も**製品自身の Countries タブが見せている**（実測）
- ② **本番で拒否された指標名が解決する**こと。「名目GDP」「名目GDP（現在価格米ドル）」
  「nominal GDP (current US$)」。⚠ **#R741 の「life」もそのまま通る**こと
- ②b **推測は拒否より悪い**——`demographics` の中の `dem`、`democratic`、`popular` は指標名ではない。
  ⚠ **この行が自分の修正を一度落第させた**（最初の実装は `dem` を民主主義指数に解決した）
- ③ **拒否文が読者に意味を述べる**こと。鍵は全部残り（計画側が送り返すもの）、
  その隣に**読者の言語の名前**が並ぶこと
- ④ **Atlas が描いたものに turn の印が付く**こと。⚠ **種類の一覧を手で並べていない**こと
  （公開済みの `atlas` 節から発見する）。⚠ **読者自身のピンには付けない**こと。
  ⚠ **台帳は記録するだけで何も消さない**こと。⚠ **空の地図を「空だ」と明言する**こと
- ⑤ **自動スクロールが読者の質問（要素）に錠を取る**こと。⚠ **#R79g の半分は無傷**であること
  （最下部近傍の判定と短い返答の振る舞い）。⚠ **手で上へスクロールした読者を引き戻さない**こと
- ⑥ **操作を 1 件も行わずに死んだターンは、質問を入力欄に戻す**こと。
  ⚠ **途中まで進んだターンは戻さない**・**読者が打ちかけた文を上書きしない**・**勝手に再送しない**こと
- ⚠ `js/atlas-console.js` の行数天井（`tests/atlas-capabilities-checks.test.mjs` (#R318) ⓑ）をこの回が越えていないこと
### `tests/geo-gis-units-checks.test.mjs` (#R774)

**単位の違う 2 つの量を引き算してはならない。** 出荷されていたビルドで `1000 m − 1 km → 999`、
`10 °C − 283.15 K → −273.15` がどちらも `ok:true` だった（どちらも本当は 0）。⚠ 測っているのは
**登録された記録**（格子の値とバンドの単位）であって返り値の形ではない——欠陥は返り値の形には
一度も無かった。

- ① **換算してから引く**こと（m/km・°C/K）。答えは A の単位で述べられ、**札を落として終わらせない**
- ② **別の量は名前を付けて拒む**（`unit-mismatch`）。⚠ 「別の量」と「読めない綴り」が `verdict` で
  読者に分かれて届くこと
- ③ **沈黙は不一致ではない**——単位を述べていない格子は今までどおり引け、同じ綴りどうしはこの回の
  前とバイトで同じ
- ④ 換算しても**欠損だった画素は欠損のまま**（番兵 −9999 が倍率で実測値にならない）
- ⑤ **規則は `rasterDiff` のものではない**——`mosaic`・`compute`・`rasterCalc` が同じ答えを返すこと。
  1 つの呼び手だけで測ると、それは関数に付いた規則になる
- ⑥ **式の中では換算しない**（読者の算術を書き換えない）。リテラルは中立。`×` `÷` は綴りを作らず、
  `+` が導けた単位は**出力の列に付く**（著者は op＝`unitStatedAt:'derived'`）
- ⑦ 換算表そのもの。期待値は **SI と 1959 年の国際ヤード・ポンド協定の定義値**で、
  **測る対象の外**に書いてある（マイル・フィート・ポンド・海里・標準大気・°F の 2 点）
- ⑧ **`js/gis-units.js` が載っていなければ、この回の前と同じ答えに戻る**（載っていないモジュールが
  黙って「合っている」と言わない）

### `tests/geo-gis-geometry-checks.test.mjs` (#R774)

**日付変更線を跨ぐ面について、内外判定と面積が同じ形を意味すること。** 出荷時は同じ 1 つの
多角形を `pointInPolygon` が幅 2° の帯と読み、`areaKm2` が 4,426,211 km²（**179 倍**）と読んでいた。

- ① 継ぎ目の帯 ＝ 同じ緯度の帯。穴も MultiPolygon も同じ規則。**面積と内外の比が 1**
- ② **極が動いていない**こと——`diskFillPolys` の 89°N の円盤が、同じ半径の赤道の円盤と一致する
  （⚠ 期待値は**もう一方の円盤**から取る。同じ半径の円なので互いが参照になる）。
  補集合（509,280,824 km²）を踏まないこと
- ③ 継ぎ目にかからない環は触られないこと（幅 340° の帯を割っても答えが変わらない）。
  ⚠ **幾何カーネルが無ければ `null`**——持っていない巻き直しで測ったとは言わない
- ④ **巻き直しの正本がひとつ**であること（`js/gis-ops.js` に 2 つ目の 360° ループが生えていない）

### `tests/geo-gis-datasets-checks.test.mjs` (#R774)

**存在しない暦日と、終わりが始まりより前の期間を受理しないこと。** `2026-02-30` が
`2026-03-02` として、`{start:2026-09-17, end:2020-01-01}` が `timeRefused:null` として通っていた。
裸の年・BC・`YYYY-MM`・時刻つき・ゾーンつきが壊れていないこと、`interval` の逆転した行が
`readable` に数えられず件数が読者に届くこと、新しい拒否コードが**宣言されている**こと。

### `tests/geo-gis-export-checks.test.mjs` (#R774)

**バンドの単位が外部 GIS へ届くこと。** IntMap は `role="unit"` と書き、GDAL は `role="unittype"` を
読む——**IntMap で書いて IntMap で読む往復では永久に露見しない**
（[[intmap-co-designed-reader-cannot-falsify]]）。⇒ 書き出した**バイトそのもの**から IFD を自前で
走査し、42112 の `<Item>` を独自パーサで読んで `role` を照合する。読み手が `role` に依存していない
ことも測る（`unittype` を同じ長さの別語に潰しても単位が読めること）。

### `tests/geo-gis-sources-checks.test.mjs` (#R774)

**表示状態が取得の答えを変えないこと。** 北東の 1 画素だけが値を持つ場は、レイヤーが ON でも OFF
でも同じ答えを返す。⚠ 測っているのは**答え**であって、プローブの点の数ではない（点を増やすのは
直っていない）。「訊けなかった」（`layer-not-visible`）と「そこには値が無い」
（`layer-values-all-missing`）が別の事実として届くこと。

### `tests/geo-gis-project-checks.test.mjs` (#R765)

**「作業を再開できる」と「その結果をもう一度出せる」は別のこと**を測る。⚠ 測っているのは
**幸せな欄が埋まっていること**ではなく、**このアプリが自分の答えについて知らないことを、
知らないと述べていること**である。

- ① **記録が、自分を計算したエンジンの版を持って登録される**こと。⚠ **配る者が載っていなければ
  黙る**こと（今日の版で埋めない）
- ② `manifest` が鎖を**入力が先の順**に並べ、取得の段は供給元と coverage を、演算の段は
  もう一度走らせられるレシピと `engineThen` を持つこと。単位が**誰が述べたか**ごと運ばれること。
  ⚠ 「いま」と「そのとき」が**別の欄**であること
- ③ **gap が出ること**——版を持たない上流・バイトを保存していない取り込み・完全性を述べない供給元。
  ⚠ 各 gap が**どの段の話か**と**読者向けの文**を持つこと
- ④ 指紋が、**同じ中身で同じ・違う中身で違う**こと。⚠ **キーの順は変えない**（並びが違うだけの
  同じ答えは同じ答え）／⚠ **地物の順は変える**（順序は答えの一部）／⚠ **格子は画素の並びと
  「どこに置かれているか」の両方**から取る
- ⑤ `verify` が**「同じ」「違う」「測れなかった」**を分けること。⚠ **指紋を取れなかったものが
  「同じ」に潰れない**こと（ここが潰れると、この仕組みは何も保証しない）。
  ⚠ 取らないと決めたことが「取れなかった」として報告されないこと
- ⑥ 版が公表され、文書がこの口と `gaps` を述べていること。知らない id が名前を付けて断られること

### `tests/geo-gis-export-checks.test.mjs` (#R765)

**「書き出せた」を、自分以外の読み手で確かめる。** #R756 の往復検査は 3 形式とも既存の読み手で
読み返しており、それは正しい第一段で、限界がある——**一緒に作られた書き手と読み手は、他の誰にも
開けないファイルについて一致できる**。不一致を出せない比較は何も測っていない。

⚠ **参照は TIFF 6.0 / GeoTIFF 1.0 の仕様から書いた読み手**で、`js/gis-geotiff.js` も
`js/gis-export.js` の定数も**取り込まない**。タグは**番号で**知っている（33550 / 33922）。

- ① この app が書いた GeoTIFF を、**この app を知らない読み手が開ける**こと
  （9×7 の float32・両軸で非対称の値なので、転置や鏡像がたまたま一致することはない）
- ① **場所**が仕様のタグから読み取れること（画素が合っていても場所が違えば別のデータ）
- ① **述べているバイト順・標本形式と、実際に書いたバイトが一致する**こと
  （`SampleFormat` が 1 のまま float を書くと、共に設計された読み手は通し、仕様どおりの読み手は
  別の数を読む）
- ② ⚠ **参照が本当に不合格を出せること**（バイト順の印・magic・IFD のオフセットを壊した 3 通りを
  実際に拒む）。⚠ 参照が**測る対象の読み手を 1 行も使っていない**こと
- ③ **文書が、この検査の限界をそのまま述べている**こと——GDAL ではないこと、緑なのは
  「仕様どおり」であって「QGIS で開ける」ではないこと。
  ⚠ この検査自身が最初**主題を持たない針**で、`/GDAL/` が文書のどこかに在れば通る形だったので
  **通ってしまった**（[[intmap-claim-needle-is-an-inclusion-list]]）。いまは**その節の中の、
  その主張**を見る

### `tests/geo-gis-raster-checks.test.mjs` (#R764)

**境界の画素をどう数えるか**と、**止められること**を測る。⚠ 1 画素だけの格子を使い、辺を整数に
取ってあるので、**期待される重みは読者が手で確かめられる比**（緯度帯が同じなら面積は Δλ に比例する）
であって、実行から写した数ではない。

- ① **既定は動かない**——`boundary` を述べない呼び手は `center` の答えをそのまま得る
- ② `allTouched` が、区域の触れた画素を丸ごと採ること
- ③ `fractional` の重みが **0.4 の区域で 0.4** になること。⚠ **内部の画素は 1 のまま**（端だけが分けられる）
- ④ 面積の規則を渡されなければ `fractional` は `fraction-needs-area-rule` で断ること
  （**黙って `center` に落ちない**——別の問いに、完全に見える数で答えることになる）
- ⑤ 知らない規則が、語彙を添えて断られること
- ⑥ **重みが効くのは「地面」だけ**——`count` と `sum` は画素を 1 つとして数え、`sumTimesAreaKm2` と
  区分ごとの面積は重みを取る
- ⑦ `zonal` op の**各行**が `_boundary` を持って出ること（後から検算できること）。op 側も語彙を添えて断ること
- ⑧ **中止が、それまで `ctx` を渡されていなかった 6 つの演算に届く**こと
  （`filter`・`buffer`・`dissolve`・`timeWindow`・`join`・`compute`）
- ⑨ ⚠ **測るのは註ではなく実行表**——`RUN` のどの行も `ctx` を渡されていること。註が表と食い違って
  いたのがこの回の欠陥そのものなので、文を読んで確かめることはしない。
  ⚠ `ctx` を渡さない呼び手が待たされないことも測る（2 つ目の実装を作っていないこと）

### `tests/geo-gis-measure-checks.test.mjs` (#R764)

**球面近似はどこまで信用してよいのか**を、推測ではなく実測で定める。⚠ **参照は測る対象の外にある**
——WGS-84 楕円体上の Vincenty 逆解法を**このテストの中に別途実装**して突き合わせる（カーネルから
取ってきた参照は何も測らない）。緯度 7 点 × 距離 6 点 × 方位 4 点。

- ① 相対誤差が **0.6 % を超えない**こと。⚠ **小さすぎても落ちる**——差がほぼ 0 なら、参照が実装と
  同じものになった合図である
- ① **1,000 km までは、誤差は距離ではなく「どこで・どちら向きに」で決まる**こと。
  ⚠ **この検査は最初に書いたときと逆のことを述べている**——「距離に依らない」と推測して掃引したら
  赤道で 0.561 %〜0.378 % と動いた。**主張を実測に合わせたのであって、実測が通るまで枠を広げたのではない**
- ① **5,000 km ではその一定性が崩れる**こと（長い経路は通過する緯度を平均するので、
  「その場所の誤差」ではなくなる）
- ① **10 km での差が 100 m 未満**であること（都市の規模で使ってよいか、読者が判断できる形の数）
- ② 半径がアプリに 1 つしかないこと（`js/gis-geometry.js` が自分で 6371 と書いていないこと）、
  そして**文書が測った範囲をそのまま述べている**こと

### `tests/geo-gis-sources-checks.test.mjs` (#R763)

**表示用の値ではなく、原データが解析へ流れること**を測る。⚠ **実測された欠陥は「欄が無い」ではない**
——点の標本を実装している **18 行のうち、数を返すものが 0 行だった**（どれも値を丸めて単位を連結して
いた）ので、気温も降水も標高も区域統計に対して `layer-values-not-numeric` を返していた。唯一通っていた
`aod` は、単位文字列が**たまたま空**だったから通っていた。
⚠ **stub は本物のレジストリより高機能ではない**——`measure` を持たない行に `number` が付かないことが、
② を「言い直し」ではなく「測定」にしている。

- ① 数量を述べた行が、**読者に見せる文と、その文を作った数の両方**を渡すこと。`js/map-ui.js` の数値
  レイヤーが `measure` を持つこと。`_om` の文が、返している数から作られていること
- ② `「12.3°C」` と見せる行が **12.3 の格子**になること。レイヤーが述べた**単位が帯に載る**こと
  （呼び手の宣言のほうが勝つ）。⚠ **数を述べない行は今までどおり文字列として断られること**（緩めていない）
- ③ **「取得に失敗した」「値がどこにも無い」「文字列だった」が 3 つの答え**であること。
  `js/gis-raster.js` の `failed` と `empty` が**重ならない**こと
- ④ **1 点で全体を断じない**こと（中央が欠損でも周辺に値があれば拒まない／どこも答えなければ今までどおり断る）
- ⑤ ラスタの取得語彙に **`time` と `band`** が在り、`toRaster` が実際に下へ渡すこと。1 地点 1 値の
  供給元に帯を指定したら**黙って 0 番を返さず**断ること
- ⑥ **一度も描かれていない行**でも `load()` を述べていれば読めること。読み込み失敗が「表示をオンにしろ」
  にならないこと。`js/map-ui.js` の 3 行がその扉を実際に述べていること
- ⑦ loader 経路の絞り込みが、**描画経路と同じ predicate**（`IntMapLayers.narrow`）を通ること
- ⑧ **非同期の扉に呼び手が居る**こと（`js/` からの `acquire()` 呼び出しは出荷時 **0 件**だった）。同期の
  扉が今までどおり `supplier-is-async` で断ること。両方の扉が**同じ要求を組み立てる**こと
- ⑨ この回が足した拒否コードが**宣言され、読者への文（en+jp）を持つ**こと

### `tests/geo-gis-ops-checks.test.mjs` (#R763)

**演算を通っても、時点・単位・失敗が落ちないこと**を測る。⚠ **読むのは登録された記録**であって、
ターンの返り値ではない——返り値の経路は最初から動いていて、**だから誰も気づかなかった**。

- ⑩ **格子だけ借りた入力は、答えの時点に投票しない**こと。2020 年の格子を 2025 年の格子へ合わせた
  記録が 2020 年のままであること、貸した側が時点を述べていなくても**こちらの日付が消えない**こと。
  ⚠ **両方が値を出す演算では今までどおり両方が投票する**こと（緩めていない）。⚠ そしてそれを述べるのは
  **走った runner** であって、`DECL` に書かれた op ごとの表ではないこと
- ⑪ **prefix を付けて結合した列の単位が、新しい名前へ付いていく**こと（派生記録に読者は宣言し直せない）。
  `fieldStatements` が **prefix を自分で解釈しない**こと（別の op の引数を推測しない）
- ⑫ **演算自身が失った行が、その記録に残る**こと——入力が全部 `all` でも `partial` になり、`computed.failed`
  と `from`（op の id）を持つこと。入力が沈黙していても述べられること。⚠ **何も落とさなかった run が
  落としたと述べない**こと。理由の語彙が `js/gis-sources.js` の 1 つであること

### `tests/geo-gis-cancellation-checks.test.mjs` (#R759)

**「Worker が在ること」と「普段の分析が Worker で走ること」は別**を測る。Node には `Worker` も
`Blob` も無いので、**本物のプロトコル（`{type:'run'|'progress'|'done'}`）だけを実装した偽の口**を
`js/gis-raster.js` に注入する（偽物が本物より高機能だとバグを通り道で直してしまう・#R585）。

- ① **2 つの経路がバイト単位で同一**であること。⚠ 一致だけでは「両方が同じだけ間違っている」を
  緑にするので、**独立に書いた期待値 fixture** を別に持つ（NaN・±Infinity・宣言された sentinel・
  sentinel を宣言しない帯）
- ② **中止が走行中の算術に届く**こと（実測: 400 万画素のうち報告できたのは 1.6%、閉じの進捗は来ない）。
  止めたあとに主スレッドで走り直さないこと
- ③ Worker が無い／塞がれている／死んだときに主スレッドで完走し、**理由が結果に残る**こと
- ④ **登録されているが誰も呼ばないジョブの数**——実体（`jobNames()`）から数え上げ、増えていないこと
### `tests/atlas-agent-repeat-checks.test.mjs` (#R760)

19 本。**判定・反復・ターン台帳**。出荷している `makeAtlasCapabilities()` / `runTurn()` と状態モジュールを
**実際に評価する**（#R505）——ソースを読む検査は、どの経路が先に立つかを見られない。

- **宣言された面の再描画は `already_there`**——`meta.painted` を出す面（色分け・線・多角形・輪郭）
  について、同じものをもう一度描いた呼びが `not_rendered` にならないこと。
- **宣言を保持していない面は今までどおり `not_rendered`**——申告は**読むのであって信じない**
  （これが無ければ「描いたと言えば通る」判定になる）。
- **同じ判定の `partial` は打ち切りに数え、判定が変われば数えない**——後者が無いと、
  まだ仕事を終えていない呼びを取り上げてしまう。
- **宣言された恒久的な拒否は、引数ではなく種別で数える**——言い換えた再試行も同じ拒否として
  数えること、**何も宣言しない拒否は今までどおり引数で数える**こと。
- **道具の結果が `code`（理由の語）を運ぶ**こと。
- **ターン台帳が開いて閉じる**こと——応答・停止理由・取り消し・例外のそれぞれで。
- **監査の所見は `auditNote` に乗り、`unverified` を立てない**こと（2 つの事実に 1 つの綴りを
  使わない）。

### `tests/atlas-admin1-checks.test.mjs` (#R760)

8 本。**形が覆う第一級行政区分**（`js/atlas-admin1.js` の `coveredBy`）。同梱の索引を実際に読んで測る。

- **内包・部分的な重なり・接していない形**の 3 通り。
- ⚠ **bbox の前置きふるいが偽陰性を出さない**こと——**ふるいを外した全数走査と同一の集合**が
  返ること。索引を使った run どうしを突き合わせても原理的に見えない欠陥なので、**比較相手は
  測る対象の外に置く**（#R743）。
- **高緯度の円が円のまま**であること——経度の度は緯度で縮むので、1 つの度半径で書くと北で
  細い楕円になる。
- **`limit` を超えたら `truncated` で申告する**こと（黙って切らない）。
- **索引が読めない（`index_unavailable`）と該当 0 件が別の答え**であること。
- **国で絞り込んだ走査が、その国の単位だけを見る**こと。

### `tests/atlas-turn-engine-checks.test.mjs` (atlas-turn-engine)

26 本。**ターン機構の構造**。出荷している `runTurn()` を、本物のレジストリ・schema・道具の面と、
**決定的な台本**（1 手に 1 つの返答）を返す偽のモデルで**実際に評価する**。プロバイダには何も訊かない。

- ① **`unobserved` は status の 1 つで、完了ではない**（`ok` は false）。出荷しているカメラの検証器が、
  合成されていないページで `unobserved / not_rendering` を返すこと。**同じ呼びの 2 回目は実行されず**
  （dispatch に届くのは 1 回）、「実行済み・効果は観測できなかった」と述べる注記つきで最初の結果が返ること。
  `partial` は今までどおり再実行されること（借りが残っているので）。
- ② **1 手の中で競合キーが重ならない呼びが同時に走る**こと——**時刻の重なり**で測る
  （`map.highlight` と `map.line`、読むだけの `research` 2 本）。**モデルが読む順は呼んだ順**のまま
  （2 本目が先に終わっても）。重なるもの（`map.highlight` どうし）・節全体を書くもの（`time`）・
  書いた後に読むもの（`look_at_map`）は**直列**。読者への質問は後続を `turn_ended` で返す。
  足跡を渡さない呼び出し元では従来の直列。
- ③ **`find_capability` を 1 回した次の手で、見つかった能力を名前で直接呼んで操作に届く**こと
  （rail 型——find → run_capability の envelope の手が要らない）。昇格した道具は固定の道具の**後ろに追記**
  され、先頭は同じ並び。昇格名と `run_capability` の同じ呼びは 1 つの呼び出し。昇格した道具も自分の
  schema で検証される。CORE にある能力は昇格せず CORE 名が示される。
- ④ **ページの値（レイヤー名）が変わっても、宣言も ai-proxy のキャッシュ鍵の元（`cacheBasis`。
  proxy の該当範囲を esbuild で型を外して評価）も変わらない**こと。値は `check` で今までどおり検証される
  こと。昇格は鍵を動かさず、固定の道具の変更は動かすこと。`maxOfferedTools` が proxy の `MAX_FN_TOOLS` と
  等しく、超える分は昇格せず `run_capability` の道が名指されること。
- ⑤ **proxy が 1 ターンの呼び出し回数を数えていない**こと（`openTurn` に `maxCalls: null`。ターンは費用で止まる）、
  およびエージェントがサーバの数を書き写していないこと。

### `tests/atlas-legacy-protocol-removal-checks.test.mjs` (atlas-legacy-protocol-removal)

6 本。**Atlas の伝送は関数呼び出しの 1 本だけで、撤去した 1 本の文字列の伝送が届かせていたものは何も
失われていない**こと。本物のレジストリ・schema・道具の面・`runTurn()` と、**protocol 2 の形（`text` と provider の
`output` item）でしか答えない偽のモデル**で実際に評価する。

- ① **生きている全能力が、関数の呼び出しだけで届く**こと——`run_capability` で各能力を、schema から導いた
  最小の引数で呼び、dispatch に正しい名前で届くか、**その能力の schema を添えて**型付きで返される
  （＝名前は届いており、正しい呼び方がモデルに渡る）。`unknown_tool` / `unknown_capability` は 1 件も無い。
  基本の道具は自分の関数名で呼ぶ。provider に宣言される関数は基本の道具そのもの。
- ② **JSON の中に書かれた `tool_calls` は実行されず、捨てられもしない**——`readReply` が `callsInText` として
  報告し、出力の門が `calls_in_text`（名前つき）で Atlas に返し、次の手で関数として呼ばれたものが 1 回だけ走る。
- ③ 関数の呼び出しと並んでいたら、関数のほうだけが 1 回走り、書かれたほうについての注記が結果の横に載る。
- ④ 古い形を書き続けるモデルでも、門の既存の予算（`maxOutputGate`）で返したあと強制の回答が読者に文を届ける。
- ⑤ protocol 2 を求めた 1 手に protocol 2 の無い応答（parse できない本文・meta の無い応答・protocol 1）が来たら、
  `js/ai-core.js` が `provider_malformed` として投げ、別の形でやり直さない。protocol 2 を求めていない呼び出しは
  従来どおり。
- ⑥ `SYS()` は 1 つの形しか持たず（`_aiProto` を環境に置いても同じバイト）、道具を JSON で貼らず、
  `tool_calls` という語を含まない。`FINAL_SCHEMA` に呼び出しの欄は無い。

### `tests/landing-showcase-checks.test.mjs` と `tests/landing-showcase.spec.js` (landing-showcase)

紹介・授業ページと見本の地図（`Architecture.md` §8.6）。
- node: `node scripts/landing.mjs --check` が緑（生成物 26 本が生成器と一致・捕えたリンクが宣言と一致）。リンクの日付・
  宣言外のパラメータ・レイヤー・カメラのずれを入れると**それぞれ**落ちる。en/jp が同じ鍵、ページの数字が持ち主の値、
  ページが名指す資産が全部 dist/ へ写る、sitemap に全ページと共有ページ、共有ページが og/twitter/canonical/1200×630・
  meta refresh を持つ、設定の導線、Atlas の catalogue が全見本を名指す。
- node ⑦: レイヤーが無く名前だけを主張し日付を記録がちょうど述べる見本は、その日付に効力のある記録に名前があるかを
  記録に訊く（`scripts/landing.mjs` `recordNamesFor`。分け方は導出）。
- browser（ヘルメティック・1 起動）: 記録だけでは答えられない見本（レイヤー・行政区分・地図が名前を付け替えるもの）を、共有リンクの復元で開き、時計・カメラ・宣言したレイヤー（と描画）・
  `drawn` の国名と行政区分を地図に訊く。4 ページのリンク・画像・アンカー、共有ページ全部の card と、配信時に絶対アドレス（`site-origin.js` の値）になっていること（canonical・og:url・sitemap・robots）、、スクリプト有り
  （`location.replace`）・無し（meta refresh）の両方で自分の見本の地図へ移ること、320/390 px で横スクロール無し、
  日本語を選んだ読者だけが ja/ へ移ること。実測 14.4 / 15.5 / 15.4 秒（1 worker）。

### `tests/classroom-tours-checks.test.mjs` (classroom-tours)

授業ツアー（`Architecture.md` §8.6.1）。7 本、ブラウザ無し。
- ① 全段がアプリの作ったリンクに解決し（見本を名指す段は見本の `CAPTURED`、自前の段は `CAPTURED_STEPS`）、
  リンクが段の意図と一致して宣言外の状態を運ばない（`scripts/landing.mjs` `tourProblems`——見本と同じ `linkProblems`）。
  日付・宣言外のパラメータ・カメラ・レイヤーのずれ、捕えていない段、宣言から消えた捕捉、`withheld` の見本を名指す段が
  **それぞれ**落ちる。
- ② `?tour=<id>&step=<n>`＋段のリンクが同じツアーと段に読み戻る。
- ③ **語りの主張を、地図が描く記録に訊く**: 国名（`recordNamesFor`）、第1級区分（`data/hist-admin1.js`・
  `data/hist-kuni.js`・`data/hist-admin-fill.js` のその日に効力のある行）、「この範囲に区分を描かない」という不在の主張。
  反対側の日付（廃藩置県のあと・1900 年・1914 年 6 月）では同じ主張が成り立たないことも確かめる。
- ④ 授業ページ（en・ja）が全ツアーを、その最初の段を開くリンクと段の題つきで載せる。
- ⑤ 入口: `src/main.js` が `?tour=` と `#btn-tours` でだけプレイヤーを読む、設定の項目の文言が en/jp にある、
  Atlas の `panel.tour` が行にあり、catalogue が全ツアーと `addStep` を述べる。
- ⑥ 段が「レイヤーをオンにする」よう求めるとき、その棚とレイヤーの名がアプリ自身の表示名である。
- ⑦ プレイヤーがリンクから `tt`・`l` を読むこと、授業モードの「残す一覧」が名指す箱（地図・出典表示・凡例・通知）が
  ページと各モジュールに実在すること。
- browser は新しい spec を作らず、`tests/landing-showcase.spec.js` の最初の見本を**それを通るツアーのアドレス**から開き、
  授業モードのパネル・→ キーで次の段（アドレスとカメラ）・Esc での終了を同じ起動で測る（増分は実測の中央値 0.4 秒）。

### `tests/tour-builder-checks.test.mjs` (tour-builder)

ツアー作成（`Architecture.md` §8.6.2）。6 本、ブラウザ無し——作成器を node で**実際に動かす**（地図の view の持ち主と
共有リンクの復元を、js/map-ui.js が登録する形で差し込む）。
- ① codec（`js/tours.js`）が日本語を含むツアーを `z`・`j` の両書式で往復し、各段の断片を地図の codec で書き直す
  （地図を名指さない断片はリンクの無い段）。壊れた `t` はツアーにならない。
- ② `?tour=custom&t=…&step=n` が同じ読み手で読み戻り、宣言ツアーのアドレスは形を変えない。
- ③ 段は `MapState.hash()` そのもの。追加・挿入位置・移動・編集（与えた欄だけ）・差し替え（語りは残る）・削除・表示（共有リンクの復元）。
  再読み込み（新しいインスタンス）で下書きが戻る。
- ④ 共有リンクが下書きに復号し、断片が段 1 の地図。
- ⑤ 上限は実測の 8,192 バイト。圧縮で消えない文で段を足し続け、「near」が「over」より**先に**出ること、超えたら
  リンクを渡さず、1 段減らせば渡すこと。
- ⑥ Atlas の `panel.tourBuilder` が行にあり、catalogue が述べる。
- browser の常設 spec は足していない（テスト時間の天井）。作成時に一時 spec で、ピッカー→作成→2 段→並べ替え→コピー→
  再読み込み→読者として開く（授業モード・→ で段 2・アドレス・カメラ）→編集→プレビュー→390 px に収まる、を通した（dev-notes）。

### `tests/teachers-and-entrances-checks.test.mjs` (teachers-and-entrances)

4 本、ブラウザ無し。
- ① 教員ページに「自分のツアーを作る」の節があり、引用するラベルがツアー作成器・プレイヤー自身の文言（en・jp）である。
- ② 紹介系ページと組織向けページの全部が、互いと歴史ページの入口（`history/`）へリンクする。期待する集合は
  `PAGES`・`ORG_NAV`・`HUB` から計算する（手で並べない）。
- ③ 紹介ページ本体から歴史ページの入口へ行ける。`robots.txt` が両サイトマップの目次（`sitemap-index.xml`）を指し、
  サブパス配信で読まれない旨の註が残る。
- ④ アプリの設定が組織向け 3 ページと支援ページを開き、文言が en・jp にある。

### `tests/domain-portable-checks.test.mjs` (domain-portable)

9 本。**サイトのアドレスは 1 つの正本（`supabase/functions/_shared/site-origin.js`）から導かれ、
ドメイン直下でも `/IntMap/` 配下でも同じビルドが動く**こと。正本以外にアドレスの綴りが無いこと
（`check:static` の規則 `site-address`）、`CUSTOM_DOMAIN` が空なら `dist/CNAME` を出さず値があれば出すこと、
1 つのビルドを 2 つのベースパスに置いて index が参照するローカル資源が両方で取れることを、実際に配信して確かめる。

### `tests/migration-order-guard-checks.test.mjs` (migration-order-guard)

5 本。**変更が足した migration は base の最新より後に並ぶ**こと（門は `npm run check:migrationorder`、判定は
`scripts/migration-order.mjs` の純関数）。実測した事例（base の最新 20261002100000 に対して 20261002090000 を足す）が
名指されること、後の時刻と base 自身のファイルは通ること、同じ時刻も拒むこと、このリポジトリの migration が
全部 14 桁の版を持ち重複しないこと。

### `npm run check:migrationorder` — 並行 PR が古い時刻の migration を後から入れない（`tests/migration-order-checks.test.mjs`）

PR が `supabase/migrations/` に**新規に足す** migration の版（ファイル名の 14 桁）が、base（`origin/main`）の最新以下なら赤
（同時刻も赤）。base に既に在る migration の**改名・削除**、同じ版を名乗る 2 本も赤にして述べる。赤のときは付け替え先を
`git mv <旧> <新>` で出力する（現在時刻と base の最新の遅いほうの後ろ、複数なら順序を保つ）。base は `MIGRATION_BASE_REF`、
PR では `GITHUB_BASE_REF`、手元では `main`。CI のチェックアウトは深さ 1 なので base の先端をその場で fetch し、
**取れなければ警告でなく赤**（かつての `check:static` の規則は `HEAD^1` を読めず警告で通っていた）。main への push は
比べる先が無いので通す。⚠ 残る穴: PR が緑のあとに別の PR が新しい版で先に入る競合は、その PR の CI を再実行するまで見えない。

### `tests/generated-file-merge-driver-checks.test.mjs` (generated-file-merge-driver)

9 本。**人が書かないものの衝突は、merge driver（`scripts/merge-driver.mjs`）が解く**こと——どれも一時リポジトリで
2 本の branch を本当に `git merge`／`git rebase` して、git が残したバイトで確かめる（このリポジトリの config には
触れない）。① `--install` が冪等で、clone の worktree からも同じ driver が見える。② `tests/global-surface-baseline.json`・`tests/durations.json`・ratchet の件数を両側から動かして、merge でも rebase
（main が %A になる側）でも衝突が残らない——両側が動かした測定値は main の値、件数は両方の移動の和、名前の集合は
和集合で並びを保つ、perf は「build して `--update`」の印が残る。③ `TOTAL_BUDGET_S` と `HISTORY`、`plan(N)` と表の
一覧、文書の件数が解け、結果が構文として通る。両側が変えた**日付**は衝突のまま人に返る。④ 2 本が能力を 1 つずつ
足すと `js/atlas-capabilities.js` の生成領域の衝突が解け、`--finish` が**本物の** `scripts/atlas-caps.mjs --write` を
merge 後の入力で走らせ、`--check` が一致を認める。⑤ script の無い branch でも普通の衝突マーカーが残る（片側だけの
ファイルを黙って残さない）。⑥ **自分を生成物・台帳と名乗るファイル**（`GENERATED`／`生成物` の見出しが script を
名指す・`GENERATED … BEGIN` の領域・`"//"`／`"_"` が書き手を名指す JSON）を発見し、全部が `.gitattributes` で
その script のまま宣言されていること、再生成コマンドの script が在りフラグを知っていること、台帳が driver の書く
形（`JSON.stringify` とその字下げ）と 1 バイトも違わないこと。⑦ 整数を足すのは件数に読めるときだけ（日付・版・
`#PR`・百分率・時刻・先頭ゼロ・負になる結果は衝突のまま）。⑧ `worktree.mjs`（`new`・`status`）と
`master-sync.mjs --sync` が登録を呼ぶ。

### `tests/map-state-store-checks.test.mjs` (map-state-store)

15 本。**地図の状態は `js/map-state.js` の SCHEMA が 1 回だけ宣言し、URL・共有リンク・セッション・Atlas の snapshot はその写像**
であること。`encode` / `decode` が純関数で、無い欄は「無いこと」が意味する値（`tt` 無し＝今・`ct` 無し＝主の時計に従う）、
出荷済みの見本リンク 10 本がバイト単位で往復一致、復元は世代つきの 1 回の適用で新しい復元が古い段を止め、変化の通知は
`restore` と `reader` を区別する。門: `js/map-state.js` 以外で URL の状態パラメータを手で解析・連結したら赤（パラメータ名は
SCHEMA から導く）、`location.hash` と `history.*State(` の直接の使用はファイルごとの件数で固定。

### `tests/atlas-capability-single-source-checks.test.mjs` (atlas-capability-single-source)

**能力 1 つ＝宣言 1 つ**であること。項目（`js/atlas-cap-*.js`）が行・schema・run・説明文の断片（`doc`）・読者の言葉・方針・
カメラの事後条件・地図チップ・監査の台帳を持ち、カタログ・dispatch・find_capability の索引・SYS の能力表・登録表の方針・
回答の族はそこから導出される。移行の前後でモデルに渡るテキスト（カタログ全文・各能力の説明・schema・道具の定義・121 問の
検索順位）がバイト同値。門: 項目の外に能力 ID をキーにした表や能力 ID を並べた名前つきの一覧があれば赤（移行前の HEAD で
7 表を名指しで検出）。全能力の説明文を書き換えても手書きカセットはバイト同値のまま（カセットは順位だけを記録し、
再生時に今の宣言で説明し直す）。

### `tests/platform-backend-checks.test.mjs` (account-data-center / my-places)

5 本・データベース無し（DB の半分は `supabase/tests/23_account_data_center_test.sql`）。① **カタログの完全性を
migration そのものから**——`auth.users` を指す列か uuid の `user_id` を持つ表を全 migration から発見し、その全部が
`account_data_catalog` に en と jp の説明を持ち、説明の行はどれも所有される表を名指す（一覧を書かない）。
② 目録・書き出し・`save_place` は口座を名指す引数を持たず `auth.uid()` で決め、anon から EXECUTE を剥がされ、
目録・書き出し・アカウント削除の 3 つが同じ `_owned_by_user_cols()` を歩く。③ 出荷される純関数を**評価**する
（書き出しのファイル名・目録の分け方——説明の無い表も隠さず数える・場所のまとめ方と照合・失敗文が 2 言語）。
④ Atlas の能力 6 本を**代役の DB で実行**する——未ログインは利用者にしか出せない入力（`SIGN_IN_REQUIRED`）、場所の
指定が無ければ訊く（地図の中心を使わない・何も保存しない）、同じ場所の 2 度目は「保存済み」、複数一致の削除は
何も消さない、表示は作ったピンを返す。⑤ 3 つの入口は動的 import（起動経路に載らない）、書き込む操作要素は
効果を宣言する。


### `tests/news-next-checks.test.mjs` と `tests/news-next.spec.js` (news-story)

node 10 本・データベース無し（DB の半分は `supabase/tests/25_news_story_test.sql`）。出荷している
`js/news-story-core.js` を、**本番の `news_events` 18,786 行を出荷する migration に PGlite で通した答え**
（`tests/fixtures/news-story-prod.json`・7 見出し）で評価する: ① 名前は文の書き方の見出しの大文字の割合で決まる
（AfD・German は名前、state・election・文頭の Far は名前でない）② 提案される流れ（nino 単独・ceuta 単独・ferry +
indonesia・haze + indonesia・AfD は 2 語に絞る・提案が無い見出しは null で語は出す）③ 返った行は全部の語を見出しに
持つ ④ 年表は UTC の毎日で 0 の日を持ち、広がりは累積 ⑤ 広がりの線は本当に最寄りの先行地点へ ⑥ 再生位置 i が
見せるのは i 日目までの全部 ⑦ 地点の無いもの・海上・切れた取得は数えて言う ⑧ `?story=` の読み書き（サーバーが
書けない綴りは捨てる）⑨ 語を切る規則は SQL の 1 か所で、`news_story` はその式の索引の述語の下で引き、
`MAX_SHARE` は送られる ⑩ 入口 4 つが 1 つの遅延本体に届く。
spec 4 本は共有ページで、DB の 2 つの口を同じ fixture で答える: カードが提案の語で開き地図に点が描かれる（レンダラから
数える）・再生が 1 日ずつ進み、その日までの点だけが描かれる・チップで問い直しリンクが語を名指す・閉じると地図から消える。
### `tests/wave4-news-checks.test.mjs` (wave4-news)
今日の世界（NEWS-EVENTS §18）。node 14 本・ネットワーク無し。出荷している `js/news-edition-core.js` を、**本番の
`news_events` が本体と同じ問い合わせに返した 2026-10-05（UTC）の 619 行**（`tests/fixtures/news-edition-prod.json.gz`）で
評価する: ① 窓に入る規則と件数（新しく 561・続く 58・2 媒体以上 144・地点不明 44）② 順位は媒体・記事・早い初報で、
行の届く順に依らない ③ サーバーが窓の外の行を返しても版に入れない ④ 前回以降は前回より後の初報で、前回が無ければ
何も「新しい」と言わない ⑤ 国は輪郭から（Novosibirsk → RU）・地点のあるものは国か海上に必ず入る ⑥ 窓（直近 24 時間・
UTC の日・今日の途中・未来の日は無い・2 月 30 日は日でない）⑦ `?edition=` の読み書き（推測した値を信用しない）
⑧ 前回の時刻は後ろへ戻らず、満杯の保存は「残せなかった」と言う ⑨ テキストのコピーと再生の順 ⑩ 本体がサーバーへ
同じ規則と順で訊き、時計が「いま」のときだけ前回を書き、扉・入口（サーバーの head count）・Atlas の行が 1 つの本体に届く
⑪ Atlas の検索が「今日のニュース」「what happened today」などで `news.edition` を先頭に返す ⑫ プライバシーポリシーが
このブラウザに残すものを en と jp で言う ⑬「前回から N 件」は入口・カード・Atlas が同じカウンタ（前回の時刻ごとに保持・失敗は null）を読み、窓は印だけを持つ ⑭ js/ の全ファイルで `styledata` がクリックを登録し直さない。
### `tests/security-next-checks.test.mjs` と `tests/security-next.spec.js` (security-next)
「このページの通信」とセキュリティのページ。node 9 本: ① `data/connection-ledger.json` は台帳の導出と同一で全行を持ち、
各行は 4 つの形のどれか 1 つ ② 「送るもの」の符号すべてに読者の文が en と jp で在る（台帳の `SENDS` と両向き）
③ 記録の鍵はスキーム＋ホストだけ（自分のオリジン・data:・blob: は記録しない） ④ 集計・証人の区別・CSP の拒否は
別・上限を超えた分は `overflow` に数える ⑤ 本物の台帳で判定する——パターン行・完全一致が優先・ポートは問わない・
外のドメインを呑まない・`link`／`dormant` の行に通信したら食い違い・個人に近い分類が先 ⑥ 台帳を読めないときは
誰も「名前が無い」と言わない ⑦ `sw.js` を sandbox で動かし、worker の要求だけが window へ届き、要求そのものは
変えない ⑧ 設定のボタン・起動経路の import・en/jp の文・Atlas の行 ⑨ `security.html` の数と文は台帳と
`index.html` から、報告ボタンは用件 `security` の相談フォームへ、関数・最後の migration・フォームが同じ語を持つ。
spec 1 本（実ブラウザ）: 経路で満たした要求・WebSocket・CSP が拒否したスクリプトが一覧のそれぞれの節に出る、
Playwright 自身の記録した main frame の完了した要求が一覧に全部ある、開いている間に増えた接続先が出る、Escape で閉じる。
同じ boot の後半（wave4-security）: 秘密を入れたキーと共有アドレスの他のページのキーを入れ、「この端末に保存されているもの」が
キーを「ログインとキー」に、他のページのキーを「名前の無いもの」に置き、値を一切表示せず、2 回押しで 1 件消し、「この端末から消去」で
再読み込みし、ページ自身が開いていたデータベース（消去要求に `blocked` を返す）が再読み込み後に消えていて、他のページのキーが残る。
### `tests/security-hardening-checks.test.mjs` (security-hardening)
10 本・ネットワーク無し。どれも規則を**実データで評価**する。① ロックの全依存辺が範囲を満たす（読めない指定と欠けも 0）・
実ロックの全 caret 下限を 1 patch 下げるとその辺がその位置で赤・範囲の読みが node-semver の答えと一致 ② JWT は
ファイル中の全部を見る（公開キーの後ろの service_role も）・運用の資格情報の形を実行時に組み立てたトークンで拒む・
追跡された text ファイルが全部秘密の検査の母集合に入る ③ `developers.html`・`ja/developers.html` の見本を vm で動かし、
枠の地図以外の窓・他の origin からの返事を無視する ④ `publicAddress` が IANA の特殊用途の IPv6 と、IPv4 を運ぶ全表記
（mapped・NAT64・6to4）を中の IPv4 で判定し、`resolvesPublic` が私的な答えを 1 つでも含む名前を拒む ⑤ ロックを
勧告データベースに照会する workflow の job が在り、配る依存を全深刻度で、毎週と PR で、読むだけの権限で走る。
### `tests/watch-places-checks.test.mjs` (watch-places)
7 本・データベース無し・ネットワーク無し（DB の半分は `supabase/tests/26_place_watches_test.sql`）。① 判定
（`supabase/functions/_shared/place-watch.js`）を**評価**する——種類ごとに自分の尺度で近さと強さ、変化なら新しい鍵・
再発表なら同じ鍵（警報の鍵に発表時刻を入れない）、初回は何も新着にしない、読めなかった種類は理由つきの「未確認」で
その種類の既読を保つ、`SEEN_MAX` では新しい方を残す。② 判定が名指す数（既定値・半径の上限・M の床・既読の上限）と
migration の既定値・CHECK を照合する。③ ページの読み手と実行器を代役のフィードで——USGS 1 要求・ニュース 1 問い合わせが
全ての見守りに答える、警報はレイヤー自身の点判定で区域内のものだけ、レイヤーがオフなら「未確認」。④ 見守りを端から端まで
（初回の基準をアカウントに保存 → 新着 → トースト 1 回 → 同じものを再び知らせない → 既読がアカウントへ）。⑤ Atlas の能力（places.watch・unwatch・watchDigest・watchSeen）を
代役の DB で実行（未ログイン・入力なし・2 度目・見守っていない場所の停止）。⑥ 入口は動的 import、書き込む操作要素は効果を
宣言し、撤去済みの `tab.monitors` を呼ばず、AI を呼ばない。
### `tests/widget-watch-unify-checks.test.mjs` (widget-watch-unify)
5 本・ネットワーク無し。ウィジェットの定義を**読み込んで描画**する。① 「見守る場所」のカードは本物の `js/place-watch.js`
（代役のアカウントとフィードで `checkNow`）の `digestData` の新着だけを、その文で並べ、ボタンはアカウントの「見守る場所」を
開く。旧 ID `intmap.monitors` はこのカードの別名で、板のどのカードも撤去済みの `window.IntMapMonitors` を読まない。② 「監視は
サイドバーにあります」と未登録の `tab.monitors` を呼ぶ経路が `js/` に無い。③ 「保存地点の警報」と見守りが同じ地点に
同じ警報を出す（区域が地点を含むものだけ。周辺の矩形なら 3 件出ていた）。④ 「国のウォッチ」は出荷している Natural Earth
10 m で、ピンの地点がその国の中にある見出しだけを出す（TR・RU・NO・NE に無関係な見出しが出ない・JP と FR に自国の見出し・
場所不明の擬似座標は数えない・散らしたピンは元の地点で）、警報はその国の alpha-3 で訊き、国の選択肢は
`validateConfig` が保つ alpha-2（国・祝日のカードも）。⑤ 警報の判定は見守りの読み手に訊き、板に矩形を持たない。
### `tests/collection-workspace-checks.test.mjs` (collection-workspace)
4 本・データベース無し（DB の半分は `supabase/tests/24_collection_workspace_test.sql`）。① migration の扉——`save_view` /
`publish_collection` / `copy_shared_collection` は uuid を取らず `auth.uid()` で口座を決め anon から剥がされ、2 表とも
`authenticated` に INSERT が無く `anon` には何も無い。`anon` が呼べるのは `shared_collection` だけで、コメントに理由を持ち、
答えを**名前つきの欄**から組む（`user_id`・`id`・`email`・`token` の欄が無く、行ごとの `to_jsonb` も無い）。② 出荷される
純関数を**評価**——トークンでない値は読まない・リンクはページ自身のアドレス・閉じるとクエリから `collection` だけを外す・
地図だけのコレクションも 1 群・外から来た地図は codec が書き直す（codec が書かない欄は消える）・地図の名前は題か日付。
③ Atlas の能力 4 本を**代役の DB で実行**——公開はコレクションの指定が無ければ訊き何も呼ばない・存在しない名前は
一覧を返す・結果がリンクを運ぶ・2 度目は同じリンクで「公開済み」・公開していないものをやめるのは「もう済んでいる」・
複数一致の地図は開かない・地図は共有リンクの復元で 1 度だけ開く・表示の無い地図は保存しない。④ 入口は動的 import
（起動経路に載らない）・ログイン待ちのトークンの鍵を auth-ui とカードが共有する・書き込む操作要素は効果を宣言する
（公開は `outward`）。
### `tests/wave4-community-checks.test.mjs` (community-maps)
5 本・データベース無し（DB の半分は `supabase/tests/38_community_maps_test.sql`）。① migration の扉——掲載・掲載の取り消し・報告・写しは
uuid を取らず `auth.uid()` で口座を決め anon から剥がされ、管理の 2 本は `is_admin()` に訊く。anon に渡る EXECUTE は**全数を発見して**
`community_maps` と `shared_collection` の 2 本だけ・どちらも理由を書き、答えを名前つきの欄から組む（`user_id`・`id`・`email`・`share_id` の欄も
行ごとの `to_jsonb` も無い）。元の地図（`based_on`）を読む全箇所が「元が掲載中で非表示でない」を条件に持つ。新しい 2 表は何も持たずに始まり、
関数以外は書かない。持ち主の列 grant は広がらない。写しの受領は持ち主以外だけが残す。② DB が縛る語（表示名 40・紹介文 500・メモ 1000・
報告の理由・並び）を migration から読み、ページの定数と一致させる。③ 出荷される純関数を**評価**——名前・項目・経度をまたぐ範囲・地球全体・
届いた数の文・両言語。④ 扉と Atlas の能力 5 本を**代役の DB で実行**——目録は GET・与えられないものは送らない・空の名前は DB に訊く前に拒む・
掲載はコレクションの指定が無ければ訊き、表示名が無ければ訊き（Atlas は作らない）何も掲載しない・結果がリンクを運ぶ・掲載していないものを外すのは
「もう済んでいる」・題が 2 件に一致すれば開かない・地図が無ければ範囲を訊く。⑤ 入口は動的 import・アカウントの行・ギャラリーの宣言された
イベント・`js/community-maps.js` は markup を書かない。
### `tests/collection-workspace.spec.js` (collection-workspace)
1 本・自分で起動する（クエリは起動時に 1 度だけ読まれるので、起動そのものが主題）。公開の読み取り
`shared_collection` を PostgREST の形で答え（migration の適用の有無に依らない）、`?collection=<token>` で開いたページを
測る——① 閲覧専用のカードが題と場所・地図の一覧を出し、アドレスのトークンだけを問い合わせる、② 2 つの場所が
セッションのピン（`user-pins`）としてその位置に入りカメラが枠に収める、③ 一覧の地図を押すとアドレスがその地図の
`v=` / `tt=` になりカメラが移る（共有リンクの復元）、④ 未ログインの「マイプレイスに追加」はログインを開きトークンを
このタブの `sessionStorage` に残す、⑤ 閉じるとアドレスから `collection` が消え待ちトークンも消える。

### `tests/wave4-security-checks.test.mjs` (wave4-security)
「この端末に保存されているもの」。node 10 本・ネットワーク無し。発見と一覧の実関数を、注入したソースと偽のブラウザで評価する。
① リポジトリの全書き込みに種類と en/jp の語があり、配る台帳が導出と同一、Cookie の設定 0 ② 語の無い新しい書き込み・
書き込みの消えた行・Cookie・読めない名前をそれぞれ拒む ③ 名前を束縛で読む（const・連結・テンプレート・`?:`・キーのオブジェクト・
名前を返す関数・別モジュールの包み関数・`indexedDB` を引数で受けた `idb.open`）、ストレージでないオブジェクトは数えない、
`caches.keys()` から読み戻した名前は新しい名前でない ④ 種類の語が台帳の順に en/jp で在る ⑤ 照合は完全一致が先・長いパターン・
同じ領域だけ、ログインのセッションは `signsOut` の credential ⑥ 偽のブラウザに秘密を入れ、観測・モデル・書き出しのどこにも
値が出ない、種類の順・名前の無いもの（共有アドレスの他のページ）・件数・`valuesIncluded:false` ⑦ 「この端末から消去」は台帳が
名指すものだけ、台帳を読めないときは何も消さず誰も「名前が無い」と言わない ⑧ 廃止した AI のキーをどのモジュールも保持しない
⑨ Atlas の行・設定のボタンとリスナ・`security.html`／`ja/` の種類ごとの数が台帳と一致・Privacy §2 の文（en/jp）。
⑩ ログインのセッションの行は supabase-js の式を `src/vendor.js` の URL で評価した IntMap 自身の名前で、他のプロジェクトのセッションに当たらない・
固定部分が IntMap のものと証明できないワイルドカードは `bulk:false` が無ければ門が拒む（⑦ は一括消去がそれらと他のプロジェクトのセッションを取らないこと）。

### `tests/gis-pipeline-forecast-checks.test.mjs`

パイプラインと外部予測データ。**① 地域を動かすと、地域を使う段とその下流だけが再計算される**（無関係な枝は同じデータセットで再取得もされない）
**② 失敗した段の下流は `skipped`・`stale` で、旧い地域の答えが残らない** **③ 既存の系譜から `capture`、取り込みは `not-capturable`**
**④ プロジェクトの保存・再開のあとも段が見つかる** **⑤ 推計・不確実性は別データセット、観測は参照のみ、利用者の条件は比較にだけ**
**⑥ 失敗した取得は 0 でなく欠測** **⑦ 実在する 2 つの API 以外を名乗らない**。本物の `gis-datasets / gis-ops / gis-project` を使い、
`gis` の扉と HTTP だけを差し替える。実 API への 1 回の疎通は 2026-11-20 に別途確認（検査は網に出ない）。

### 地図上の不透明度と重なりの回帰試験

`tests/atlas-float-text-glow.spec.js` は、MapLibre の最初のフレームで連続した不透明度操作がそれぞれ反映されることと、明示したフェードが働くことを検査する。フローティング Atlas、凡例、座標にひも付くポップアップの表示矩形も比較する。出典カードのリンク装飾は `tests/atlas-cited-answers.spec.js` が検査する。

## CI の臨界経路・push 前の検査・merge 後の再実行 (`tests/verify-flow-efficiency-checks.test.mjs`)

**測った 2026-11-25（直近 36 run）。** 1 回の CI は中央値 16 分。待ちを決めるのは最も遅い 1 本で、Regression 3 台は
中央値 876 秒（最大 1,108 秒）、Gates は build（中央値 309 秒）を待ってから 495 秒、build を読むゲートの
`check:assets` 1 本が 523 秒だった。赤は 36 run 中 Regression 5・Gates 4・build 1 で、1 本の PR が 4 回走ったうち 3 回は
手元で先に分かるものだった。変えたのは **待ちの形** であって、走らせるものを減らしたのではない。

| 何を | どう | 捕まえる力 |
|---|---|---|
| build を読まないゲートは build を待たない | `gates`（build 不要・3 台）は run の開始と同時に走り、`gates-build`（`ci-gates.mjs --pool build`）だけが build の後。`--check` が 2 つの pool が宣言済みゲートの分割になっていることを見る | 全ゲートが 1 回ずつ。変わらない |
| `check:assets` を全コアで | `scripts/asset-report.mjs` が worker で分担。ファイルごとの判定は（ファイル, コーパス）の関数なので結果は同じ | 同じ実 `dist/` に対し旧実装と JSON 完全一致（旧 30 分 55 秒 → 56.9 秒・ローカル）|
| Regression 3 → 5 台 | 計画は測定秒で詰める（任意の n で分割）。最長 1 ファイル（約 630 秒）が下限 | 全ファイルが 1 回ずつ |
| ゲートの台帳を実測へ | `.github/gate-cost.json` は 2026-09-17 の値で `check:assets` を 115 秒としていたが実際は 523 秒 | バランスだけを決める（構成は変わらない）|
| merge 後に、PR で緑だった木と同一なら試験を再実行しない | PR の run が全 aggregate 緑のとき `green-tree-<tree>` の受領証を残し、main の push の `reuse` が **同じ tree** の受領証を見つけたときだけ Regression・Gates・Browser を飛ばす。**build は常に走り**（公開されるバイトはそこで作る）、aggregate は受領証があるときだけ skipped を通す | main が動いていれば tree が違い受領証は無い＝従来どおり全部走る（#1138/#1139 型の「各々緑・合わせて赤」を捕まえる）。夜間の run は常に全部走る |
| push 前に 1 コマンド | `npm run preflight`（`scripts/preflight.mjs`）。差分から、名指すテスト・到達するゲート・build（とそれを読むゲート）を**ファイルの中身から**導き、並列で走らせ、赤を 1 回で全部出す | CI の代わりではない。見えないもの（ディレクトリを glob するテスト・pgTAP）は CI の仕事のまま |
| `worktree.mjs status` | 12 回の `gh` 呼び出しを直列から並列へ。何もキャッシュしない（毎回その場で訊く） | 出力は同一。29 秒（`--brief`）・37 秒 → 14 秒 |
| USB ミラー | ミラー段で内容比較して同一だったファイルを検証段で 2 度読まない（コピーしたファイルは両側を再読） | 検証の対象（書いたバイトが正しいか）は変わらない |

### 公開ページが実行時だけ取得する地理データ

`node scripts/web-browse-runtime-probe.mjs` は、インストール済みの Chromium の通信を外部接続なしで CDP から観測する。
静的なページと設定に URL がなく、ブラウザーが別ホストの拡張子なし URL を組み立てる場合に、
応答の MIME 型で GeoJSON を見つけ、得た URL を既存のダウンロードに渡して地物を読む。
同じページでエラー応答、非公開 DNS、書き込み、Cookie、認証ヘッダー、署名付き URL を除外する。
常設の `real-browser-checks.test.mjs` は、候補を返す条件と読み取り用メソッドの審査を Node で検査する。

### 公開 GIS・原図の回復

`atlas-map-source-evidence-checks.test.mjs` は凡例の小見出し・複数図の範囲指定・番号の欠落・切断、周縁だけのゆがみ、変換方式の選択から独立した
最終検証を確認する。`atlas-live-stream.spec.js` は原図取得後と地物登録後にページを再読み込みし、
配信元に問い合わせずに保存した版を開き、同じ地物を GeoJSON に書き出せることを確認する。
`atlas-source-map-reconstruction-checks.test.mjs` は親子凡例、図内の除外枠、観測線と補間、二次補正の逆変換を検査する。
`gis-original-image-overlay-checks.test.mjs` は元の画素の透明度、補正の曲がり、対応点範囲、表示不能範囲を検査する。
ブラウザー試験では図内の凡例を持つ原図の両側を抽出し、凡例の範囲を隠した半透明の原図を同じ保存版から描く。
`atlas-catalog-period-evidence-checks.test.mjs` は初期の西暦年、無効日、開区間、カタログの公称範囲と
実際に取得した観測の違いを、検索と Atlas の事前確認の入口で検査する。

`atlas-geographic-source-recovery-checks.test.mjs` は未収録のサービスと原図の発見、アフィン変換の
独立検証点、分類不能画素の集計、取得済み原図の再利用を測る。`atlas-live-stream.spec.js` の原図ケースは、ログイン済みページを既存の試験と共有し、Atlas の
ファイル取得から PDF 曲線・SVG 線と穴付き面の抽出、出典と期間の記録、参照面との IoU、次の GIS 演算までを
ケース名に依存しない原図で通す。
`atlas-map-registration-models-checks.test.mjs` は、未使用の検証点での二次補正の誤差、折り返しと
外挿の拒否、重複地物名と検証用の留保を測る。既存の原図ブラウザー試験には、SVG の名前付き記号を
別の地点データセットと照合し、二次補正で線を登録する経路を含める。モデルを置き換えた画像試験では、
原図と地物名が画像読み取りに届き、返された推定画素位置と参照地点から登録できるかを確認する。
Atlas の実行整合性は、計算入力と欠損画素、地図入力に依存する再開、部分結果、数値の出典照合、GIS の互換性、評価の消化状況を `tests/atlas-execution-integrity-checks.test.mjs` などの対応する Node 検査で確認する。
`tests/atlas-claim-evidence-checks.test.mjs` は、未見の観測値で対象・指標・期間・方向・単位を一つずつ変え、取得した本文の位置や HTML 表の見出しまで照合する。`tests/atlas-research-evidence-checks.test.mjs` と `tests/atlas-checker-observations-checks.test.mjs` は委譲と統合知識の入口を通して、取得済み文書への誤った支持判定、別の港の数値、再確認を検査する。いずれも有料モデルを呼ばない。
添付付きの依頼を止め、停止カード、回答下のボタン、通常の入力欄から続けたときの画像・依頼の鍵・入力を `tests/r783-attach-recall.spec.js` で照合する。上流のモデルと費用停止を固定し、ブラウザー内の送信と読解は製品の経路を使う。

### Atlasの保存版・地域・根拠・操作を利用者の入口で照合する

公共交通の回帰では、`atlas-transit-agency-checks.test.mjs` が別位置・別名の駅、取得できる配布原本、
地名を冠した別名でも経路から渡された選択条件のまま公表線が読めること、未照合の一乗車区間だけを渡す操作を
検査する。`transit-cross-feed-checks.test.mjs` は、別時刻表の
乗換時刻・停留所と公表線の識別子・公表線上の越境を検査する。`transit-cache-coverage-checks.test.mjs` は
配布索引と時刻表の日付の一致、重みに応じた解放、処理中のデータの保持を検査する。

`tests/gis-result-handoff-checks.test.mjs` と `tests/work-products-checks.test.mjs` は保存・編集・再読込・書き出しの順に値を追い、分割した成果物の欠落や破損も調べる。`tests/r783-attach-recall.spec.js` はAtlasの添付欄で作業ファイルを選択してから、端末に保存された観測値を読む。


費用と成果の評価では、`tests/atlas-audit-evaluation-checks.test.mjs` が、推論強度の指定を省いた費用照会と、正答日を否定した回答の採点を検査する。`tests/atlas-checker-observations-checks.test.mjs` は、検証役の引用やデータ参照を取得済みの本文・実行結果に照合する。`tests/work-products-checks.test.mjs` は、成果物を並行追加した後に両方を再読でき、同じ操作を再送しても増えないことを確かめる。

委譲と知識の回帰では、`tests/atlas-delegation-observed-results-checks.test.mjs` が採用可否と子の実行状態を照合する。`tests/atlas-research-result-provenance-checks.test.mjs` は指標 ID で結んだ日英の観測、測定条件の相違、切り詰めた本文からの知識保存を検査する。`tests/atlas-document-read-windows-checks.test.mjs` は同時取得の通信回数・版・読者ごとの受領範囲を確かめる。`tests/atlas-knowledge-observed-claims-checks.test.mjs` は計算・GIS の数値で対象・指標・期間を差し替え、以前の保存済み知識も読み出して検査する。

### Atlas の保存資産と地図の Undo

`tests/atlas-cited-answers.spec.js` の `Atlas recovery assets` は、実 Chromium・IndexedDB・Web Crypto で、旧保存形式に残る全種類の参照と孤立資産の
回収、部分失敗した地図の保存再試行と成功分のヒープ解放を確認する。アプリを再読み込みし、隠れた 12 件の地図と添付の
読取回数、選択した地図の座標・スタイル、選択した添付の復元、登録済み Undo による色・配色・表示名の回復を照合する。

### Atlas の長い調査・探索・精算

`tests/atlas-execution-continuity-checks.test.mjs` は人工の提供元応答を実アダプターへ渡し、assistant の段階、原因を特定した 400 復旧、既送結果の再送、救済回答の検証と未完からの再開を確認する。子の入力の末尾、全文契約・入力順、永続ジョブの別名・実行枠、長文章の通信失敗も同じ検査で扱う。

`tests/atlas-execution-contracts-checks.test.mjs` は計画・目標検証のID、ページ付き索引、検索記録の再読、子の完全な能力スキーマ、版付きセルと完備したゼロ件、停止直前の利用量、再表示と続行を実行経路で検証する。
`tests/atlas-resumable-evidence-checks.test.mjs` は前景の停止と子の二度の停止、完備性の対象、表示文の範囲と数量、復元した表・数値カード・操作指示、Responses に送る道具と推論設定の追記を検査する。有料提供元の応答は通信を置き換えて検証する。
`tests/atlas-evidence-continuity-checks.test.mjs` は保存の遅延・失敗、未完事項の再読込、短い引用の位置と言い換え、画像差し替え時の再送、回答の再利用期間後の続行を検査する。
`supabase/tests/60_atlas_job_final_commit_test.sql` は最終確定の直前に停止・条件変更・リース失効が起きたときのDBの決定と完了済み成果の保持を検証する。

`atlas-child-loop-reuse-checks` は 42 手と 75 手の送信を実際の正規化処理に通し、最初の資料を呼び出し ID で再読する。`atlas-agent-repeat-checks` は同じ範囲の空振りと異なる範囲への探索を対照にして費用を照合する。`atlas-read-first-arrival-checks` は代替の読み取りが中止されても済んだ費用は残り、必須の比較は両方の結果を待つことを確かめる。`atlas-reach-checks` は登録されていない表現と異なる意味の対照で候補の順位を測る。オフライン報告は到達数と上位 5 位までの到達数を持ち、実行記録には原文と書き換え後の候補、使った能力、地図の観測、依頼全体の費用を記録する。`59_atlas_request_spend_test.sql` は中断された精算の再開と同一予約の多重精算防止を検証する。


### 公共交通の運行種別・時刻・到達停留所

`tests/transit-service-continuity-checks.test.mjs` は、夏時間切替をまたぐ複数時計の時刻表で、期限指定の経路と到達圏を公表停留所 ID で照合する。公開 ZIP の24時超の時刻、乗降時の徒歩距離、具体種別や運行事業者の条件も試す。`tests/transit-station-handoff-checks.test.mjs` は、Atlas が駅の別名・代表点・配布版に対応する公表 ID を経路から公開 ZIP に渡すことを検査する。

### `npm run check:presentchanges` — 2020 年以後の変更が一件残らず判定されているか

2020 年以後、地図は今の線で描く（js/time-borders.js `modernAt`）。これが正しいのは、2019 年より後の変更を全部捕まえて判定している間だけである。

- 検出: `scripts/build-present-changes.mjs`（ネットワークを使う）。次の 3 つを読み、国と日付でまとめて `data/present-changes.json` の `found` に書く。
  - ISO 3166/MA の OBP の変更行（Wikipedia の「ISO 3166-2:XX」の表から）
  - Wikidata の P571/P576（国、承認の限られた国家、第一級区画）
  - OpenHistoricalMap の admin_level 2〜4 の start/end
- 判定: `reviewed`。種類は boundary / claim / control / rename / maritime / subdivision で、それぞれに history と出典を付ける。
- 門: `scripts/present-changes.mjs --check`（オフライン）。次のどれかがあると赤になる。
  - 判定されていない群
  - 消えた群を判定した項目
  - 線が動いた（boundary）のに、前の線を描く localCourses を名指さず、描いていない理由（`pending`）も書いていない
- 検査: `tests/present-changes-2020-checks.test.mjs`。2022 年の併合宣言を claim、2020 年のナゴルノ＝カラバフを control、Hans Island を boundary として捕まえていることを確かめる。
