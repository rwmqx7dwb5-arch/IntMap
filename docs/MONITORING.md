# Monitoring IntMap

Independent layers:

1. **Uptime (external / black-box)** — is the live site up? Runs in GitHub Actions, no
   third-party account required.
2. **Errors (in-browser / white-box)** — what broke in a real user's browser? IntMap's **own**
   error record (no external account): uncaught exceptions are sent to the `client-errors` Edge
   Function and kept, one row per distinct defect, for the **Errors** tab of `admin.html`. A
   ring buffer in the page keeps the last errors for the Bug Report tool as well.
3. **Usage (anonymous counts)** — how is the site found and used? IntMap's **own** aggregate
   counters (no cookie, no vendor, no person) in the **Usage** tab of `admin.html` — §2b.
4. **Security advisories** — a daily CodeQL + npm audit run whose red opens the single
   `status:security-advisory` issue. Its description is in
   [`SECURITY-ARCHITECTURE.md`](SECURITY-ARCHITECTURE.md) §9 (not repeated here).

## 1. Uptime monitoring

`.github/workflows/uptime.yml` runs every 6 hours (and on demand):

- `curl`s the production URL (`vars.PROD_URL` or the default GitHub Pages URL).
- Passes only if: HTTP **200**, the HTML contains the app shell (`id="map"`), and it is
  **not** a GitHub Pages 404 page.
- On failure it opens **one** deduplicated issue labelled `status:prod-down`.
- On the next success it comments “recovered” and **auto-closes** the issue.

### What it watches

- Production URL responds.
- HTTP status is healthy.
- The real app shell is served (not a blank page or a Pages error page).

### Notifications

- A GitHub **Issue** is created on outage (and you get GitHub's normal issue email /
  notification). The Actions run itself also fails, which shows in the Actions list.
- **Deduplication:** while an outage issue is open, further failing checks do **not** create
  new issues or comments — one issue per incident.
- **Auto-close:** the first passing check after recovery closes the issue automatically.

### Why GitHub Actions (not UptimeRobot / Better Stack)

- Zero new account, zero new vendor, free within Actions minutes (unlimited for public
  repos), and the alert lands where the code lives (GitHub Issues).
- A hosted monitor (UptimeRobot free / Better Stack free) is a fine **addition** if you want
  1-minute granularity or SMS — point it at the same URL. It is not required and is not set
  up here to avoid an unnecessary dependency.

### Optional: deeper browser-level uptime

The post-deploy job already opens the site in a real browser after every deploy. To also do
this on a schedule, run `playwright.prod.config.js` from a scheduled workflow — kept **out**
of the 6-hourly probe on purpose so the monitor stays cheap and cannot flood minutes.

## 1b. The aviation feed (#R341)

`supabase/functions/aviation-feed` is the ONE thing that reads an air-traffic provider on behalf of
every reader, so it is the one aviation thing worth watching. It reports its own state, in a channel
that returns no user data and no credentials:

```bash
curl -s 'https://vpekfwdpurzejrrmacac.supabase.co/functions/v1/aviation-feed?meta=1'
```

| Field | What a bad value means |
|---|---|
| `provider` | which adapter answered. Silently falling back to `adsblol` when `AVIATION_PROVIDER=opensky` means `OPENSKY_AGREEMENT` or the credentials are missing |
| `world.aircraft` | how many aircraft the shared snapshot holds. **0 for a sustained period is the alarm** |
| `world.ageMs` | how old that snapshot is. Growing without bound means the sweeper (below) has stopped |
| `world.coveragePct` | how much of the tile lattice has ever been probed. ⚠ **Low is not a fault** — it is the honest state of a provider with no global endpoint (see [`AVIATION-DATA-SOURCES.md`](AVIATION-DATA-SOURCES.md) §1.1) |
| `upstream.rateLimited` | how many times the provider said stop. Rising steadily means the cadence is too fast for its budget |
| `upstream.saveFail` | the snapshot could not be written. The layer still serves, but every isolate starts cold again |
| `storage.hasServiceKey` / `hasAviationKey` | **presence only, never values.** Both false means the snapshot cannot persist at all |
| `backoffMs` | time left on a provider back-off |

**The sweeper** is `.github/workflows/aviation-sweep.yml`, every 5 minutes. It is the only caller
that pays for a lattice slice, and its "Report coverage" step prints the meta channel — so its run
log is a time series of the table above. A run that warns `aviation-feed refresh returned <code>`
is the provider or the function refusing; a long gap in the runs is the snapshot going stale while
readers are still served (correctly, with `x-intmap-age-ms` telling them how old it is).

⚠ **A REGION GOING TO ZERO IS NOT "NO AIRCRAFT THERE."** Separate provider failure, receiver
coverage, the tile lattice not having reached that sky yet, and a client-side filter before
concluding anything — that distinction is the whole reason `coveragePct` and the age headers exist.

## 1c. The CORS relay ladder (#R769)

> ⚠⚠ **(own-fetch-relay) THE PUBLIC LADDER THIS SECTION DESCRIBES NO LONGER EXISTS, AND THE PROBE WATCHES OUR
> OWN RELAYS INSTEAD.** `js/proxy-fetch.js` offers only this project's Edge Functions. Asked the old
> question (`https://example.com/`, which no relay of ours admits) the probe found no rung and called
> that `dead`, so the `ladder` job would have opened its issue every six hours. It now asks each of
> our relays for one real target: fetch-relay's rules and its article rule carry a `probe` URL in
> `_shared/fetch-relay-policy.js`, the specialised relays have one each in the script, and the relay
> each target goes to is asked of the page's own router. Verdicts: `ok`, `degraded` (an upstream's bad
> hour — no issue), `dead` (no relay of ours carried anything — exit 1, the issue opens), `none`
> (nothing routable — a code fact, exit 0, no issue; `tests/own-fetch-relay-checks` ⑤ fails
> first), `error` (the probe broke — exit 2, no issue). `node scripts/probe-relay-ladder.mjs --list`
> prints the targets and their relays without touching the network.
> Measured 2026-09-25 before fetch-relay was deployed: `RESULT degraded 4/10` — news-relay,
> quotes-relay, cable-geo, sv-cov carried theirs; fetch-relay answered 404 (not deployed) and
> gdelt-relay 502 (`upstream_unavailable`, GDELT's own 429).
> ⚠ The article rung is judged by its **body** (`looksLikeArticle`, the same predicate the page uses),
> not by the relay's Content-Type: the Supabase gateway serves an Edge Function's `text/html` as
> `text/plain` on the default domain. Measured 2026-09-27 on a freshly deployed fetch-relay:
> 245,526 B of Wikipedia's HTML under `text/plain` — the header test had answered «no» on every
> uptime run, so a dead article relay would have looked the same as a working one.
> The rest of this section is kept as the record of why the public ladder was removed.

`js/proxy-fetch.js` is how every reader gets a document from a host that sends no ACAO header —
news feeds, article pages, share prices, GDELT. When our own Edge relay is cold or does not cover
the URL, it falls down a ladder of **public CORS relays**. That ladder is the second black-box
dependency worth watching, and until #R769 nobody was watching it.

```bash
node scripts/probe-relay-ladder.mjs                 # the ladder, as this build builds it
node scripts/probe-relay-ladder.mjs --json          # …and the same run as JSON
node scripts/probe-relay-ladder.mjs --target https://example.com/ --needle 'Example Domain'
```

The scheduled reader is the **`ladder` job in `.github/workflows/uptime.yml`** (same 6-hourly
schedule, and on demand). Its run log is the time series.

### Why the probe does not contain the list of relays

It **discovers** the rungs by evaluating `js/proxy-fetch.js`: `globalThis.fetch` is replaced with a
stub that records the URL it is handed and then rejects, `fetchViaProxy` is called once, and because
every rung fails the call walks the ladder to the bottom — so what comes back is the ordered list of
URLs *this build actually requests*. Then the stub is removed and those exact URLs are fetched for
real.

Copying the four endpoints into the probe would make a second list that goes stale exactly the way
the first one did (#R488 — a check that pins spelling keeps a dead rule green), and reading them out
of the source with a regexp cannot work either: the rungs are *functions*, one takes the URL raw
while the others encode it, and the order matters (#R505 — a check that reads source cannot see
evaluation).

The probe introduces itself with the production site's `Origin`, because **the origin is part of the
request** (#R216): with no `Origin` header corsfix answers `invalid_origin` (400), and with the
deployed one it answers `domain_not_registered` (403) — same relay, different fact, and only the
second is what a reader gets.

### Measured 2026-09-17 — all four rungs down at once

Against `https://example.com/`, a target whose availability is not in question, from
the production origin (`Origin:` = `node scripts/site-url.mjs --origin`):

| # | Relay | Status | Time | Body |
|---|---|---|---|---|
| 1 | `api.allorigins.win/raw` | **520 / 522** | 13.0–19.8 s | the upstream's own 5xx page |
| 2 | `corsproxy.io` | **401** | 0.04–0.11 s | `{"error":"A valid API key is required…"}` — the free tier ended |
| 3 | `proxy.corsfix.com` | **403** | 0.29–0.51 s | `{"corsfix_error":"domain_not_registered"}` — the domain must be registered with them |
| 4 | `api.codetabs.com/v1/proxy` | **522** | 19.4–19.8 s | Cloudflare, origin down |

`RESULT dead 0/4`. This is a photograph of 2026-09-17, **not a permanent fact** — the whole point of
the job is that the next photograph is taken automatically. The relay list itself had not been
re-measured since #R212/#R214/#R216, which is how it could stop being a ladder without anyone
noticing.

### ⚠ One dead rung is not an alarm

A ladder exists *because* rungs break: a free relay going down, rate-limiting an egress, or moving
behind an API key is the ordinary weather this list was built to survive. Paging a human for that
would teach everyone to ignore the page.

- at least one rung answers → `RESULT ok|degraded n/4`, script **exit 0**, nothing is reported;
- none answers → `RESULT dead 0/4`, script **exit 1** — the ladder has stopped being a ladder, and
  every caller can now only spend its full 20 s budget and return `null`.

**What the scheduled job does with that** is the same thing `probe` does with an outage: it opens
**one** deduplicated issue labelled `status:relay-ladder-down` (a label of its own — a dead relay is
not the production site being down), containing the `RESULT` line, each rung's status and the date
it was measured. As soon as any rung answers again it comments and **auto-closes** the issue.

⚠ **The run itself stays green, on purpose:** two of the four rungs are down for *permanent* reasons
(a paid API key, a domain registration), so failing the run would make this workflow red every six
hours for ever — and a permanently red alarm is an alarm nobody reads, which is noise added rather
than an instrument added. ⚠ The **script's** exit code is unchanged: run by hand it still exits 1 on
a dead ladder, because one caller's reporting choice must not bend what the tool means.

The probe's verdict is not "HTTP 200": a relay's own error envelope arrives with a status and a body
too (#R446 measured what it costs to treat one as the document). A rung is alive only when the
**target's** content came back through it.

⚠ The numbers above live **here and nowhere else**. Do not copy them into `AGENTS.md`,
`Architecture.md` or a source comment — a measurement written in two places is a measurement that
will disagree with itself.

## 1d. The production Atlas, evaluated nightly

The scheduled workflow is frozen at the developer's direction. Its run history records workflow
execution, including setup failures before any question was sent. See the frozen status and the
manual and offline entry points under [Atlas evaluation](TESTING.md#atlas-evaluation--the-production-atlas-asked-every-night-scriptsatlas-evalmjs).

`.github/workflows/atlas-eval.yml` (05:41 UTC, and on demand) asks the production Atlas the questions
earlier evaluation rounds recorded, judges each turn by the criteria those rounds used, and compares
the night with the previous report (`scripts/atlas-eval.mjs`; what it measures, the regression rule
and the one-time secret setup are in [`docs/TESTING.md`](TESTING.md) 「Atlas evaluation」).

- **The reader** is ONE issue titled **「Atlas evaluation (nightly) is red」**, rewritten with the latest
  report whenever a night is `regressed` (a fact got worse, or a recorded defect is back) or
  `unmeasured` (nothing could be measured — no session, a spent token, a page that did not boot), and
  closed by the next clean night. Never a comment a night — the same shape as `scripts/deep-alarm.mjs`.
- **A missing secret fails the run** and the issue says which one. This workflow is never dormant-and-green.
- The full report (JSON, Markdown, a screenshot per question) is the run's `atlas-eval-report` artifact
  (30 days), and it is also the next night's reference.
- **The report is also on the run page** (the job summary): whether each answer-key question was answered
  right, wrong or not at all — overall and by kind of question, language and capability, worst first —
  and the same numbers for the nights before (the report carries its own history forward).
- **The map is a second axis in the same report**: whether the final map held what the question asked of
  it (the place in the frame, the route or outline drawn, the year and the units of that year) — right,
  wrong, or **unobserved** (the snapshot did not carry what the criterion reads; not a miss). A map that
  was right and is now wrong is a regression of its own; it never changes the answer's grade.
- **A wrong answer reddens the night only when it was right before** (a regression against the
  reference). A question Atlas has never answered right is a quality gap the report shows, not an alarm.
- ⚠ It costs real model calls every night, on the evaluation account's allowance — about 90 turns and up
  to one independent grade per answer-key question (`docs/TESTING.md` says what allowance that needs).
- **When it last succeeded, and why it did not run, are said in two more places** (read by
  `scripts/lib/nightly-status.mjs`): `node scripts/worktree.mjs status` prints one line at the top of every
  session while it is not green (the last success, the newest run, and the failing step's own annotation —
  e.g. the missing secrets), and the reader's status page (Settings ▸ IntMap, now) says when Atlas's answers
  were last evaluated. A run that uploaded no report is said to have **measured nothing**, apart from its colour.
- **The half that needs no session is measured every night anyway** — the `offline` job of the same workflow
  (`node scripts/atlas-eval.mjs --offline`) replays every recorded turn and measures the **reach**: whether the
  words of each answer-key question, given to the same word search find_capability runs, reach the capabilities
  its answer uses (`scripts/atlas-eval/reach.mjs`). Artifact **`atlas-eval-offline`** (30 days) and the run page.
  It checks IntMap's own code, not Atlas's answers, and never makes the run green. The live report is found by its
  name (`atlas-eval-report`), so this artifact cannot make a run that measured nothing live look «measured».
  The status page shows its counts (`atlasEval.offline` in `data/service-status.json`).

### Atlas durable job continuation

Run `node scripts/atlas-job-continuation-smoke.mjs` from an authorized environment to check the deployed runner without a model request. The probe uses the normal create, claim, continuation and artifact read paths. Its first slice stores a small deterministic collection in parts. A later lease reads those parts and filters the collection. The receipt includes the actual slice holders, both output versions and feature counts, the geometry comparison, and the recorded model calls and cost.

The probe is available only to the Supabase user configured as `ATLAS_JOBS_PROBE_USER_ID` and also requires the current job tick secret. Supply `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `ATLAS_JOBS_PROBE_ACCESS_TOKEN`, and `ATLAS_JOBS_SECRET` through the process environment. Use the dedicated test account. The command prints the outcome and the job ID, and normal account access rules apply to the retained job. A normal post-deploy page smoke checks the public entry point separately.

## 1e. The upstreams the reader's browser talks to, probed nightly

§1 watches IntMap's own site and §1c its own relays. **Nothing watched the third-party hosts the
browser code actually requests** until `.github/workflows/upstream-liveness.yml` (04:41 UTC, and on
demand). Measured by hand on 2026-09-30, before it existed: `api.airplanes.live` answered 403 and two
of the three Overpass mirrors `js/overpass.js` falls back to were silent for 20 s — each a layer that
draws nothing, found by accident.

The three OpenStreetMap Overpass endpoints must return the Eiffel Tower's Wikidata tag in its bounding box using the same POST as the browser.
The IODA check reads a numeric country alert from the Maldives, within the archived time window in
[the provider's example](https://github.com/CAIDA/ioda-api/wiki/API-Specification#outages-alerts-events-summary).
A byte-range check requests the declared prefix and verifies the returned byte count and Content-Range.
HTTP 200 records a reachable file that ignored the range. The public status records the operation tested. A 200 response with missing, malformed or unrelated content fails the check.
The archived lookup measures the ability to retrieve observations. Current outage counts come from the reader's live request.

- **What is asked.** Every row of `scripts/outbound-hosts.json` that the browser requests declares one
  representative `probe` (a real URL of the kind the product sends, and the statuses that mean the
  host is answering). `check:datagov` (rule `probe-declared`) refuses a requested row without one.
  How the probes are declared is in [`docs/DATA-GOVERNANCE.md`](DATA-GOVERNANCE.md) §4.5.
- **The verdicts.** `alive` / `refused` (a 4xx, 429, or an undeclared status) / `dead` (no answer in
  time, connection refused, DNS, a 5xx) / `unobserved` (this runner reached **no** host at all — its
  own network is down, and nothing is said about the upstreams). A host that is not alive is asked
  once more, 30 s later with twice the time limit; both attempts are in the result.
- **When the run is red.** Only on the night a host that had been **up** has now been **down for two
  runs in a row** — once per outage. The first bad night is listed as «failing» (not red; measured on
  the first day, `overpass-api.de` answered 200 in the morning and 504 twice in the afternoon), a host
  that has been dead for weeks is listed every night and never turns anything red, and a runner with
  no network turns nothing red. A job that is red every night is a job nobody reads.
- **Where to read it.** The job summary (the tables: went down / failing / came back / not alive in
  this run, each with the probe URL) and the artifact **`upstream-liveness`** (JSON, 90 days — it is
  also the next night's baseline, from which each host's streak is carried).
- **What to do when it is red.** Open the host's probe URL; if the host is gone or refuses IntMap for
  good, the layer that uses it needs another source or a removal proposal (never a silent swap —
  AGENTS.md §3-1), and the ledger row changes with it. If the probe itself is stale (the host moved
  its API), fix the `probe` — with a `why` if the healthy answer is no longer a 2xx.
- **The reader sees it too.** `.github/workflows/tle-refresh.yml` (the one unattended path onto main) runs
  `scripts/build-service-status.mjs` twice a day: the newest result becomes `data/service-status.json` — each
  host's verdict, the ledger's words for it (`what` / `whatJp`), **when it last answered** and **since when it has
  not** (`lastAlive` / `downSince`, carried night to night by `transitions()`; only what a run observed is
  written). The app reads it in three places (`js/service-status.js`): the status page, the pill of a layer
  whose request failed (joined by the URL the request asked — a relay's `?u=` target included), and the
  data-sources lists. `docs/architecture/08-ui.md` §8.1.3.
- **The record, not only last night.** The same bundle carries `history`: every measured night (up to 90), one
  character per host — `a` answered, `r` refused, `d` did not answer, `u` could not tell, `.` not probed that night.
  The status page draws a bar per night (the share of measured checks that answered) and a strip per source; the
  data-sources lists say «answered M of the last N nightly checks» for every source they can match. Only measured
  checks count: `u` and `.` are neither up nor down. The first nights were folded in with
  `node scripts/build-service-status.mjs --backfill` from the results GitHub still kept.
- **Two universes.** The probes are the browser's hosts and, since the elections layer is rebuilt weekly, the
  services it is rebuilt from (`scripts/elections/upstreams.json`, identity `elections/<pack>: <host>`). Their
  words for readers come from their own declaration (`readerLedger()` in `scripts/build-service-status.mjs`).
- **By hand**: `node scripts/upstream-liveness.mjs` (table), `--out r.json`, `--previous p.json`,
  `--summary s.md`, `--fail-on-transition`, and `--check` (declarations only, no network).

## 1f. A red nightly, handed to the change that caused it

The nightly deep tier's reader is ONE issue titled **「deep tier (nightly) is red」**
(`scripts/deep-alarm.mjs`, rewritten each night). It names the failing tests; on its own it never
named the change. Measured 2026-10-03: the scheduled CI run had not been green since 2026-08-08, and
`tests/restored-layer-before-style.spec.js` had been red four nights running with the ten merges
around its first red night nowhere on the page. A red test with no owner is walked past.

- **The section under the failures** — «Regressions and their suspects» — is written by
  `scripts/nightly-blame.mjs` in the same job, tonight included: every test red on two consecutive
  read nights, the **range** it broke in (the commit of the last night it passed .. the commit of the
  first red night), and the merges of that range that touch the spec or its **reach** (what the spec
  names, by file — `scripts/spec-reach.mjs`), each with the evidence. `#123` in that body puts a
  cross-reference on PR #123's timeline. A suspect is evidence; a merge with none is still listed.
- **The verdict arrives as a comment** on the same issue, from `.github/workflows/nightly-bisect.yml`,
  which the nightly starts once per regression and range: the test is run alone, three times, at every
  merge of the range and at the night it passed. `culprit` also comments on the PR it names.
  `passes-alone` means no merge broke it — the test fails only inside the nightly shard (its load, or a
  test before it on the same worker), so the fix is the test's isolation, not a revert.
- **At the start of every session** `node scripts/worktree.mjs status` prints the same range and the
  suspects in one line under the regression; `node scripts/nightly-blame.mjs` prints the whole of it.
- **What to do.** Read the verdict; for `culprit` / `narrowed`, fix forward on that change's surface
  (never by loosening the assertion that caught it); for `passes-alone`, find what the shard does to
  the test; for `control-not-clean` / `flaky-at-bad`, the test is unstable alone and is the work.
- **A night that could not be read is said, with its reason** *(nightly-unread)*. Measured 2026-10-13: every alarm
  since the section existed said «No test has been red on two consecutive read nights (window: 14 nights, 0 read)» —
  a verdict about nights that were never read, while the same history read all 14 on a workstation. The section
  now groups the unread nights by reason (gh's own words — the HTTP status and message on stderr, not
  «Command failed»), and a window with no night read says **«No night could be read … NOT KNOWN»** instead of
  «nothing red». If the reason is a permission, the deep-alarm job's `permissions:` is where it is granted.

## 2. Error monitoring

### Why it is our own record, not Sentry (client-error-log)

Error monitoring used to be a Sentry loader in `index.html`, dormant until a DSN was configured.
**No DSN was ever configured**, so for its whole life the loader returned on its first line: nothing
any reader's browser threw was recorded anywhere, and the only production signal was the six-hourly
probe above, which asks whether the page is *served*, not whether it *works*. The loader, its CSP
host (`browser.sentry-cdn.com`) and its setup instructions are gone. What replaced it needs no
account with anyone: the errors go to our own Supabase project.

### The path

```
window 'error' / 'unhandledrejection'
  → js/client-error-report.js          scrub, fingerprint, once per defect per page load, ≤ 10 per load,
                                        production origin only, navigator.sendBeacon (fetch keepalive fallback)
  → supabase/functions/client-errors   POST only, Origin allow-list, 64 KiB body, ≤ 10 reports per body,
                                        scrub AGAIN, fingerprint computed HERE, two shared token buckets
  → public.record_client_error         insert a new defect or add one to its count (row ceiling 10,000)
  → public.client_errors               one row per fingerprint: count, first_seen, last_seen,
                                        latest release / page path / browser, message, stack
  → admin.html → Errors                read-only table, newest first, stack behind a disclosure
```

- **One definition of a report, used on both sides:**
  `supabase/functions/_shared/client-error-shape.js`. The browser imports it to scrub *before*
  sending; the function imports the same file to scrub *again before storing* — a server that trusts
  a client's scrubbing stores whatever anyone POSTs. There is no copy to drift.
- **Fingerprint** = SHA-256 (first 32 hex digits) of the kind, the message with every number
  collapsed to `0`, and the top stack frame (file name + line:column). The same defect on the same
  build lands on one row however often it fires; a new build's bundle names give it a new row, which
  is how "first seen on this release" becomes readable.
- **Local previews never send** (the reporter is on only at the site's own origins — `SITE_ORIGINS` in `supabase/functions/_shared/site-origin.js`), so
  development and the test suite write nothing. The function still accepts `127.0.0.1` /
  `localhost` origins, so it can be exercised by hand against a local page.
- **No per-reader switch.** IntMap has no telemetry-consent setting to follow — the only switch of
  that kind, `window.INTMAP_ANALYTICS`, governs third-party analytics (off). What is sent carries no
  identity, and the privacy policy (§1, §6) states exactly what it is.

### What is recorded

The error **message** and **stack** (every web address cut to its path — no query, no fragment;
e-mail addresses, credential-shaped tokens, long quoted strings and long digit runs masked; cut to
500 / 4,000 characters), the **page path**, the **build** (`INTMAP_BUILD`), the **browser's name and
major version** (derived on the server from the User-Agent; the string itself is not kept), whether
it was an `error` or a `rejection`, and **how many times, first and last seen**.

### What is never recorded

- **No IP address.** The table has no column for one. The per-caller rate-limit bucket is keyed by
  `callerKey` — an HMAC of the caller's network under the project secret key, never the address
  ([`SECURITY-ARCHITECTURE.md`](SECURITY-ARCHITECTURE.md) §5).
- **No account, user id, session, cookie or token.**
- **No query string or fragment** — stripped from the page path and from every URL in the message
  and stack, on both sides of the wire.
- **Nothing typed** — Atlas input, search terms and form fields are never read; words that can slip
  into an exception message (e-mail addresses, long quoted strings) are masked.

`supabase/tests/10_client_errors_test.sql` measures the "no column for it" half over the catalogue,
so a later migration that adds such a column turns CI red.

### Retention

**30 days after a defect was last seen.** `public.purge_client_errors(30)` runs daily at 03:17 UTC
as the pg_cron job `client-errors-purge`, which the migration schedules itself (idempotently, and
only where pg_cron exists — it does in production). A defect that is still occurring keeps its row.

### Reading it

`admin.html` → **Errors** (admins only; the table grants an admin `SELECT` and nothing else).
Newest first; `Count` is every occurrence since first seen; release / page / browser are from the
latest occurrence; the stack is behind **Stack**.

### Always on in the page (no network)

`index.html` also keeps the **last ~25 runtime errors** in `window.__imErrors`
(`error` + `unhandledrejection`). The Bug Report tool attaches them automatically. This is
independent of the record above and sends nothing by itself.

### Bounds on the endpoint

`client-errors` takes writes from signed-out browsers, so it is bounded four ways (the numbers and
why each is where it is are in the function's own header, the canonical place):
the body ceiling and report count; the `Origin` allow-list (keeps other sites' pages out; not what
bounds a scripted caller); two shared token buckets in `public.relay_rate_buckets` — per caller
(30/hour) and project-wide (5,000/day, raised on purpose via `CLIENT_ERRORS_GLOBAL_PER_DAY`), both
**fail closed**; and a 10,000-row ceiling enforced inside `record_client_error`.

## 2b. Anonymous usage counts (anonymous-usage-counts)

### Why it is our own counter, and only a counter
The operator decided (2026-10-01) to measure what marketing reaches — page views per day, where readers
arrive from, which features they use — with IntMap's **own** aggregate counters only: no cookie, no
analytics vendor, no IP, no user id (not even for a signed-in reader), no session, no raw event row.

### The path
```
js/usage-counts.js          counts one page load: view · entry (link / embed / showcase / about / teachers) ·
                            ref (host name) · utm_* · lang (en/jp/other) · device (mobile/desktop) · layer ·
                            feature · atlas (questions) · atlas_mode (the kind each answer declared) ·
                            ready / boot_end (field-speed: the range of the wait until the map was usable and how
                            the launch screen lifted, by release and device — §2c)
  → navigator.sendBeacon     when the page is hidden or closed (text/plain, no preflight)
  → supabase/functions/usage-count   validates every row against usage-count/shape.js, drops the rest
  → record_usage_counts      (server UTC day, metric, dimension) += n
  → admin.html «Usage»       page views per day + top values per metric (usage_counts_summary)
  → admin.html «Growth»      the same totals read for marketing (below) + the campaign-link builder
```
**What may be counted is declared once**, in `supabase/functions/usage-count/shape.js` — the browser and the
function import the same file. Each feature is heard where the app already speaks (a click on its control,
its Atlas capability completing on the IntMapOS bus, the browser's `appinstalled`); a layer is counted when the
**reader** switches it on in the Layers registry (a session restore at boot is not); an Atlas question is
counted from the console's turn-start event on the same bus — the count only, never the text — and the **kind of
answer** (`atlas_mode`: text / map / chart / mixed, `js/atlas-agent.js` `ANSWER_MODES`) from the turn loop's
`{kernel:'atlas', phase:'answered'}` event, sent only when a turn hands the reader an answer (not a cancelled,
failed or empty turn, nor a question back). A turn that declared no kind is not counted, so the answers are at most
the questions.

**The landing pages are a door, not a page view.** `about.html`, `teachers.html` and the share pages `s/<id>.html`
(each also under `ja/`, all generated by `scripts/landing.mjs`) do not run the counter. A fresh navigation that
reaches the map from one of them is counted as `entry` = `about` / `teachers` / `showcase` (shape.js `SITE_PAGES`),
and — because the share page redirects to a fixed address and the others link to one — the utm tags of **that
page's** address are read from the same-origin referrer, only when the map's own address carries none. The
external referrer of a visit that went through a share page is not seen (the browser's referrer is the share page).

### Reading it — admin.html «Growth»
The questions marketing asks, from the same two readers as «Usage» (the admin-only SELECT on `usage_counts` and
`usage_counts_summary`; no further database object): visits and Atlas questions per day; visits, questions,
questions per visit and visits tagged with `utm_source`, each against the period of the same length just before
(`summary(2·days) − summary(days)`; not shown for 400 days, which is the whole retention); the entry doors
(direct = `ref` `direct`, then each `entry` value); referring hosts; each utm tag; features; layers; Atlas answers
by kind as a share of the answers counted. A metric with no row in the period says so — nothing is filled in.
The counters are separate, so the rows of one table are not a partition of the visits.

**Campaign links.** The same tab builds a link to the map or to any page `sitemap.xml` names (discovered when the
tab opens, not listed), with `utm_source` / `utm_medium` / `utm_campaign` checked against the counter's own tag
rule (a tag the counter would not store is refused there, not after it is published). The address is the site's
one address — the `<meta name="intmap-site">` the build fills from `supabase/functions/_shared/site-origin.js`
(`scripts/site-url.mjs` `fillSiteToken`); an unbuilt copy of the console says so and uses its own address.

### When nothing is sent
Do Not Track or Global Privacy Control on; the Settings switch «Anonymous usage statistics» off (or Atlas asked
to turn it off — `settings.usageCounts`), which also discards what the page had not yet sent; any origin but
production (a local preview and the test suite never send — `window.IntMapUsage.preview()` shows what would be).

### Bounds on the endpoint
A 16 KiB body of at most 64 rows; the `Origin` allow-list; per-caller (120 requests/hour, an HMAC of the
address) and project-wide (100,000/day, `USAGE_COUNT_GLOBAL_PER_DAY`) buckets, both **fail closed**; a per-request
maximum per metric; and a per-metric **daily ceiling on distinct dimensions** inside `record_usage_counts`
(`maxDims` in shape.js — a new value is refused at the ceiling, a known one still counts). A metric at its
ceiling in the Usage tab is the signal that the ceiling (an estimate) has expired.

### Retention
400 days — a year plus a month, so a day can be compared with the same day a year earlier — removed daily by
the pg_cron job `usage-counts-purge`, which the migration schedules itself (idempotently, when pg_cron exists).

## 2b2. How the AI requests went (atlas-turn-observability)

### Why
The ledger (`ai_usage`, `ai_turns`) says what a request **cost** and whether the reader was charged. Nothing said how it
**went** — how long it took, how many provider requests it needed, whether the model chain walked, whether the answer
ended. The server logged only failures (`console.error`, gone after a short retention), so a slow week or a model that
quietly stopped being reachable looked like "fewer readers". These are runtime facts, not a judgement of any answer —
evaluating Atlas's answers is not what this measures.

### The path
```
ai-proxy/ask.ts  answer()        times the request; providerCall() counts each provider request it makes
  → _shared/ai-ledger.js         healthRows() → closed (metric, dimension) rows;  recordHealth() best-effort, off the answer's path
  → record_usage_counts          the same anonymous counter as §2b  (server UTC day, metric, dimension) += 1
  → admin.html «Usage»           the `ai_*` metrics appear in the per-metric totals with the others
```
Written for every request that reaches the provider step, answered or failed — not for a request refused before it
(allowance, ceiling), which has its own answer. The browser cannot write these metrics: `usage-count` accepts only what
`shape.js` declares, and `ai_*` is not in it.

| metric | dimension | reads as |
|---|---|---|
| `ai_request` | `ok` or the typed error code (`provider_unavailable`, `provider_quota`, `invalid_structured_output`, …, `unclassified`) | ended well / how it failed. A day of `provider_quota` or 503s is visible as such, not as fewer readers |
| `ai_wall` | `lt5s` `5to15s` `15to30s` `30to60s` `60to120s` `ge120s` | wall-clock of the request. Compare the shape of one week with the one before |
| `ai_rungs` | `1` … `5`, `6plus` | provider requests that **one** request needed. `1` = straight through; a growing `2+` share = the 400 ladder is walking |
| `ai_fallback` | the model walked **to** | the `FALLBACK_CHAIN` stepped (model not found / no access). Not inferred from the provider's reported model name, which is a dated snapshot of the model asked for |
| `ai_incomplete` | the provider's reason (`max_output_tokens`, …) | answers that did not end |

### What it does not do, and never records
It **observes only**: no request is refused, shortened, retried or re-routed because of these numbers (CONSTITUTION §5,
`.agents/rules/one-pass-or-a-reason.md` §1), and a failing write changes nothing the reader receives. No account id, turn
key, prompt, answer, address or time finer than the UTC day is an argument — the same "no person by construction" as §2b
(`docs/DATA-GOVERNANCE.md`). Dimensions are closed words, typed codes, or model names from the server's own configuration;
at most 32 distinct values per metric per day (`record_usage_counts` refuses a new one past that and still counts known ones —
a metric at 32 means a code or model list changed, look at it). Retention is the table's: 400 days.

### Reading it
Admin console «Usage», or as an admin: `select day, metric, dimension, count from usage_counts where metric like 'ai_%' order by day desc`.
A day to be suspicious of: `ai_request` non-`ok` share up, `ai_wall` mass moving to `60to120s`/`ge120s`, `ai_rungs` `2+` share up,
any `ai_fallback` row. Counts are per provider request-handling, not per reader.

## 2b3. Atlas delegation health (admin «Delegation»)

### What the panel shows
Admin console tab **Delegation** (`js/admin-delegation.js`) calls the admin-only RPC `delegation_overview(p_days)` (1, 7 or 30 days) and
draws: a day table (children, ok, failed, refused, unobserved, p50/p90 latency, cost) with a stacked bar per day and a total row;
a **Root turns** row (turns, p50/p90, cost of the parent turns that delegated); and the top refusal / failure codes. An RPC error
is printed as its own text and no rows prints an empty state; nothing is filled in. A percentile the journal could not compute is a dash, not 0.

### refused vs failed vs unobserved
- **refused** — the policy declined to start the child (children or child-call limit reached, delegation off). No model call was made.
- **failed** — the child started and did not finish (provider error, timeout). The code says which.
- **unobserved** — derived by the panel as `children - ok - failed - refused` when positive: a child whose outcome was never written
  (the request ended first). It is "not observed", not "failed" — do not count it as either.

### Controls (Edge Function environment)
- `ATLAS_DELEGATION=off` — the kill switch: no child is started.
- `ATLAS_DELEGATION_CHILDREN` — the most children one root turn may start.
- `ATLAS_DELEGATION_CHILD_CALLS` — the most model calls one child may make.
- `ATLAS_DELEGATION_MODEL` — the model children use.

### The journal
`ai_delegation_journal` keeps child outcomes and root turns for **30 days**; the panel cannot show further back than that
(1/7/30 are all inside it). Rows hold counts, codes, latency and cost only: no account id, prompt or answer.

## 2b4. Atlas answer metrics (measured, never judged)

### Why
The quality of an answer is a person's judgement; production auto-evaluation is frozen. What a machine can measure without an opinion is
time and money, so that a change to how Atlas works (a lighter context, asynchronous delegation, a search evidence store, server-side
execution) can be compared on those while a person keeps judging the answers. Nothing here is a gate and nothing reads these figures to
refuse a request.

### What is recorded
- **One row per observed attempt** — `atlas_turn_metrics` (written by the page through `note_atlas_map_request` and `log_atlas_turn_metrics`, `js/atlas-turn-metrics.js`;
  retained for 90 days): time to the whole answer, **time from sending to the first usable value, table or map actually shown** (`first_useful_ms`; NULL and `useful_shown=false` when nothing was — counted apart as `turns.no_useful_rate`), model calls and
  how the wait splits between the model and operations, cost (and whether every call reported one), whether the turn declared itself
  complete, operations asked / executed / **reused** (an identical earlier call answered again — what `check:atlasrepeat` is about) /
  rejected / asked for a tool that does not exist, findings returned and how many **named a source / also held what it says / were named by the final answer** (`claims_cited` / `claims_evidenced` / `claims_backing`; one judgement, `findingBasis` in `js/atlas-job-core.js`), a `task_key` (the same request asked again after an unfinished try keeps the first try's), the moments a gathered source arrived and was first used (`evidence_arrived_ms`, `evidence_used_ms`, recorded by `markTurn` in `js/atlas-turn-metrics.js`), checks decided by a program vs a
  checking worker, and the one tool that took most of the operation time.
  Version 4 also records `observed_fetches` and `repeated_fetches` for browser data reads attributed to this turn by its signal.
  Instrumented readers include deadline-bound reads, Overpass mirrors, the relay ladder and the company sites index. Each issued attempt counts even on failure
  or an HTTP cache hit. A second GET or HEAD of the same URL, method and byte range counts as a repeat, including relay retries of the same original resource.
  Overpass identifies its read-only POST by the exact query and mirror in memory. The three mirrors are three attempts at one logical read.
  These are lower bounds. Independent page loads, uninstrumented readers and server-side traffic are outside the count. No resource URL is sent.
  `goal_outcome` records met, unmet or unobserved from the goal check, alongside the count of evidence-bearing requirements or verified image checks.
  A live continuation inherits the resource identities in memory, so its first read can repeat a previous attempt.
  The owner's `atlas_request_accounting(request_key)` includes an `observations` object when at least one attempt sent version 4.
  It sums observed requests, duplicate reads and observed model calls across the request, and reports the latest attempt's goal outcome.
  Model calls reconcile browser and journal root counts by their greater observed count per attempt, plus the journal's child calls.
  Compare `observed_attempts` with the enclosing `attempts` to see missing fetch observations. An unobserved final attempt cannot verify the request.
  Older clients leave these fields NULL.

- **Version 5 display and follow-up observations** use the final renderer witness for the turn's map, mounted table rows and panels, and the available file card or a completed browser export. An off-screen map and its accompanying completion message cannot start the display timer. The first observed presentation of any usable output is recorded, even if other outputs are missing. `map_outcome` distinguishes all surfaces seen, at least one known not visible, and incomplete observation. Goal confirmation requires evidence and a positive map witness when a map is the declared output or was produced in a mixed answer. `completion: unobserved` retains its own value.
- **Version 6 map intent** uses the typed requirement at intake and its later assessment to count map requests. An attempt with recorded intake and no completion stays eligible and unobserved. An optional map shown with no map requirement does not enter the map cohort. The owner report separates intake and completion from the map witness, and exposes observed parent, child and durable-job subtotals alongside the reconciled request total.
- **Resources fetched again on a continuation** (`refetched_resources`) are distinct read identities already seen in an earlier attempt at the same request. The first attempt and continuations without a comparable in-memory baseline leave this field NULL. The owner report returns the sum and the number of attempts with a baseline. Neither the query nor the URL leaves the ledger.

- **One row per model call** — `ai_delegation_journal` (30 days): latency, tokens, `cached_tokens` (the provider cache), cost, outcome. The
  journal's `root_key` is the answer's `turn_key`, which is how a child's contribution and the slowest path of a delegating turn are read.

### The figures and where they come from
| Figure | From |
|---|---|
| time to the whole answer (p50 / p90) · time to the first useful result | `turns.total_ms_*`, `turns.first_useful_ms_*` (v5 and newer). Historical display times appear under `turns.legacy_first_useful_ms_*`. `turns.no_useful_rate` uses the v5 cohort. |
| cost per declared completion and per evidenced outcome | `cost.per_success_micros` and `cost.per_confirmed_micros` divide the same lifetime spend of requests active in the window by their respective success counts. Spend includes failed attempts and associated durable jobs. The latest attempt must have positive goal evidence to confirm a request. When not fully priced, the `*_observed_micros` fields give the observed floor. `cost.traced_rate` gives the full cost coverage. |
| outcomes without observation | `cost.unobserved_tasks`, `cost.unobserved_rate` and `cost.unobserved_observed_cost_micros` track their count, share and observed spend. `turns.completion_unobserved_turns` is the count of explicit unobserved completions. |
| requested maps | `cost.first_map_confirmed_rate` uses first attempts carrying a map measurement and is accompanied by the eligible and unobserved counts. `cost.per_confirmed_map_micros` uses spend for requests with a recorded map and divides by requests with both a visible final map and positive goal evidence. |
| completion rate | `turns.completion_rate` records declarations. The evaluation report compares observed deliverables with the criterion for each request, including claimed completions where the displayed map differs. |
| the capability it needed was found | `turns.capability_found_rate` = 1 − unknown-tool asks / operations asked |
| duplicate operation rate | `turns.duplicate_op_rate` = reused / asked |
| cache rate | `calls.cache_rate`, `calls.root_cache_rate` |
| each child's contribution | `children[]`: calls, ok, share of the children's cost and waiting time |
| what slows the whole turn | `families` (slowest child as a share of the parent's wait) and `turns.critical_tools` |
| findings: named a source / hold what it says / named by the final answer | `turns.cited_claim_rate`, `turns.evidenced_claim_rate`, `turns.backing_claim_rate` (rows of `metrics_version` 2; `grounded_claim_rate` is the older name of the evidenced tally) |
| checks decided by a program vs a model | `turns.program_verified_share` |

All from ONE admin-only RPC, `atlas_metrics_overview(p_from, p_to)` (window clamped to 90 days; a ratio with nothing to measure is `null`).

### How to compare a change
1. Note the moment a change reached production (the PR's merge / deploy time).
2. In the signed-in admin console on the production site, run for the window before and the window after (same length, same weekdays):
   `copy((await sb.rpc('atlas_metrics_overview', { p_from: '2026-11-18T00:00:00Z', p_to: '2026-11-25T00:00:00Z' })).data)` and save each result as JSON.
3. `node scripts/atlas-metrics-report.mjs before.json after.json` prints every figure for both windows, the change, and whether it moved in the
   better direction. It says nothing about whether the answers improved — a person decides that — and it exits 0 whatever the numbers are.
4. Read the figures together: a faster answer that completes less often, or a cheaper one with fewer sources, is not an improvement.
   The first_useful figure is the wait the reader feels; total is what the answer costs in time.

### What is decided by a program vs a model (claim verification)
`js/atlas-claim-check.js` decides, before a checking worker is started, what a program can: a coordinate out of range, a ring that does not close
or a polygon the geometry kernel calls invalid, one quantity stated in units of different dimensions. A claim whose value fails a check is
`contradicted` with basis `program` and the checking worker is never asked about it; a value that passes is only noted as well-formed (never
`supported`). What is left — whether a source says it, why something happened, how far a publisher can be trusted, a multi-step argument — goes to the
model. There is no list of kinds of claim: which claims reach the model is what the checks found. A task whose claims were all decided starts no checker.
Every claim is checked under an id (`<task>#<n>`, its position), and the checker returns it; a reworded claim is still matched.
The map-drawing outcome is already decided by a program (the renderer is asked whether it is compositing — `check:atlasrepeat`), and arithmetic in an
answer's text by `js/atlas-verify.js`.

## 2c. How long readers wait, by release (field-speed)

### Why
Every speed instrument IntMap had was a lab instrument — the bytes a start-up downloads (`check:perf`) and one
phone profile on one runner (`scripts/frame-profile.mjs --boot`). None of them is a reader: a release could pass
every ceiling and still make the map slower to become usable on the phones people hold, and nothing would say so.

### The path
```
index.html __imBoot          the launch screen records when and how it lifted (idle / timeout / no-renderer)
  → js/usage-counts.js ⑥    once, when js/boot-stage.js interactive() resolves: shape.js bootRows —
                            ready    = <release>.<m|d>.<1s|2s|3s|4s|6s|8s|12s|20s|late>
                            boot_end = <release>.<m|d>.<idle|timeout|no-renderer>
                            (<release> = the build stamp's minute and short sha). Not counted when the page
                            started hidden or prerendered, or was hidden before it became usable, or carries
                            no release. Same beacon, same consent rules as §2b.
  → usage-count (server)    each speed row counts ONCE per caller, release and UTC day (shape.js speedOnce):
                            a no-refill token in relay_rate_buckets (scope usage-count:speed-once) under the
                            caller's HMAC key (callerKey — never the address); a second reading that day is
                            dropped. So a «page load» here is a network a release reached that day: readers
                            behind one address are one reading. The token row is swept after 48 idle hours.
  → usage_counts            (day, metric, dimension) += 1, admin-only like every other count
  → public.field_speed()    the ONE public reading, over a FIXED 14-day window (no argument: a window the
                            caller chose could be narrowed to one day and differenced): per release and device, the SHARE in each range and
                            each ending (whole percents) and a band (100+ … 10000+); groups under 100 withheld; no count, no day
                            only releases on main's first-parent history are published (field-speed.mjs knownReleases);
                            the function refuses future / 90-day-old releases and one speed dimension per request
  → scripts/field-speed.mjs  quantiles (half / 3 in 4 within N s) and the verdict (below)
  → scripts/build-service-status.mjs → data/service-status.json `fieldSpeed` (tle-refresh.yml's bot PR, twice a day)
  → the status page «IntMap, now» (section «How fast IntMap opens for readers»), Atlas `system.speed`,
    `node scripts/worktree.mjs status` (the brief prints a line only when a release is worse)
```

### The verdict
Per device: the newest release with **300+** page loads against the release with 300+ before it. It is **slower**
when the share of its loads usable within the older release's 3-in-4 wait fell by **10 points** or more (at 300 per
side that is ≈ 2.4 standard errors of the difference); **faster** the other way; **less reliable** when the wait held
but the share whose launch screen lifted on a settled map fell by 10 points. Without two such releases the answer
is «not judged» and says why — never «same». The numbers and their expiry are in `scripts/field-speed.mjs`.

### What to do when it says slower
`node scripts/field-speed.mjs` lists the releases; the two named in the verdict bound the change (`git log
<older-sha>..<newer-sha>`). Reproduce with `node scripts/frame-profile.mjs --boot` on both, and look first at what
moved onto the start-up path (`check:perf`'s eager rows, `js/boot-stage.js`'s plan).

### Until the migration and the function are deployed
`field_speed` answers 404 (`PGRST202`) and the usage-count function refuses the two metrics it does not yet know;
the bundle says «field_speed answered HTTP 404 (the function is not deployed yet)» in `unread` and the page says the
record could not be read.

## Error classification (§8.5)

Not every failure is a product bug. `shapeReport()` in `_shared/client-error-shape.js` drops the
classes below before anything is sent or stored (the same list the Sentry filter used, moved there);
the uptime probe and `prod-smoke` apply the same idea:

| Class | Example | Treated as |
|-------|---------|-----------|
| IntMap code exception | `TypeError` in a handler | **Real** — recorded |
| External API transient | GDELT 503, Overpass 504 | Not a product bug — filtered |
| Rate limit | Open-Meteo 429 | Not a product bug — filtered |
| Network / offline | `Failed to fetch`, `ERR_*` | Not a product bug — filtered |
| User cancel / abort | `AbortError` | Filtered |
| Missing data / fallback | resolver "not found", handled fallback | Filtered |
| Blocked resource (tests) | `Could not load image` (hermetic block) | Filtered |
| Cross-origin / no information | `Script error.`, a non-Error rejection | Filtered |
| Browser extension | top frame in `chrome-extension://` etc. | Filtered |

## False positives

- **Uptime**: a single failed 6-hourly probe opens an issue; if the next probe passes it
  auto-closes. GitHub Pages propagation right after a deploy can cause one transient miss —
  the issue self-resolves. If you see flapping, widen the probe or lower the cadence.
- **Errors**: browser-extension noise (`ResizeObserver loop`, extension-injected scripts) and
  the transient classes above are filtered. If real crashes are being hidden, tighten the
  `BENIGN` list in `supabase/functions/_shared/client-error-shape.js` (one list, both sides).

## When something fires — order of checks

1. Is the **uptime issue** open, or is this an error spike in **admin.html → Errors**? (outage vs. bug)
2. Did it start right after a deploy? Compare `INTMAP_BUILD` / `build-info.json` `sha` with
   the last deploy.
3. Is it IntMap's code or an upstream provider? (check the stack / classification)
4. If it is a bad deploy → **roll back** ([`docs/INCIDENT-RESPONSE.md`](INCIDENT-RESPONSE.md)).
5. Reproduce locally, fix, re-release ([`docs/INCIDENT-RESPONSE.md`](INCIDENT-RESPONSE.md) §5–7 — there is no staging gate; CI green is the release).
