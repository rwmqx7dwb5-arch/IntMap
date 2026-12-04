/*  IntMap · The one Overpass client
 * ----------------------------------------------------------------------------
 *  ⚠⚠⚠ WHY THIS IS A FILE AND NOT A COPY OF THE SAME LOOP IN EVERY CALLER.
 *
 *  Every feature that asks OpenStreetMap «what is inside this box» asks an Overpass API server, and
 *  each of them used to carry its own mirror list and its own loop over it. Two of those loops —
 *  the historical-network router (js/routing-ops.js) and the drone pre-flight's restricted-area
 *  check (js/drone-ops.js) — were the same four lines with NO CLOCK AT ALL, walking the three
 *  mirrors one after another and waiting for each one for as long as it chose to take.
 *
 *  MEASURED on the nightly deep run, 2026-09: the three mirrors answered 504 after 12 s, 102 s and
 *  93 s. A walk with no deadline therefore took 207 s to say «no», and the route search and the
 *  drone plan sat on 「読み込み中」 for that long; the specs that pin them ran out of time before
 *  they could reach the line that says «Overpass is unreachable from this runner, skip». Measured
 *  again from this machine the same week, for the Bedford–Cambridge rail corridor the router asks:
 *  overpass-api.de answered 200 with 955 KB in 6.1 s (0.95 s of it the body), overpass.kumi.systems
 *  answered 504 after 44.9 s, and overpass.private.coffee had not answered at all after 130 s.
 *  One healthy mirror answers in seconds; a sick one does not answer in minutes.
 *
 *  ══ THE CLOCK, AND WHERE ITS NUMBER COMES FROM ════════════════════════════════════════════════
 *  An Overpass query states its own time limit: `[timeout:N]` is the number of seconds the server
 *  may spend on it before it gives up and says so (Overpass QL «timeout:», default 180 when absent).
 *  That is the caller's own statement of how long this answer is worth, so it is the WHOLE budget
 *  of a call — across all mirrors, not per mirror. Walking three mirrors at N each is exactly how
 *  207 s happened: the declared minute had been multiplied by the number of servers.
 *
 *      budget  = N s + BODY_SLACK_MS            (a caller may LOWER it with `budgetMs`, never raise it)
 *      patience = budget / number of endpoints   (sequential calls; `race` makes it 0)
 *
 *  ⚠ BODY_SLACK_MS is the time the client needs after the server is done — the response body in
 *  transit. OBSERVED: 0.95 s for the 955 KB corridor above, the largest answer the app asks for
 *  (`out geom 6000`); 5 s is that with a margin for a slow link. EXPIRES if a caller starts asking
 *  for answers an order of magnitude larger. It lives here and nowhere else.
 *
 *  ══ WHAT HAPPENS WHEN A MIRROR DOES NOT ANSWER ══════════════════════════════════════════════════
 *  A mirror that has not answered within its `patience` is not abandoned — the NEXT mirror is
 *  started beside it and whichever answers first wins (the others are aborted). A mirror that fails
 *  in a way that is OBSERVED — a refusal, a non-2xx status, a body that is not JSON, a 200 whose
 *  `remark` says «runtime error» (the server timed out or ran out of memory and the elements are a
 *  fragment), or an answer the caller's `accept` rejects — hands over to the next one at once.
 *  Each of those is a different server doing the same work, not the same request made twice
 *  (.agents/rules/one-pass-or-a-reason.md §5). A slow-but-healthy first mirror still has the whole
 *  budget to finish; a dead one costs `patience`, not minutes.
 *
 *  When every endpoint has failed, or the budget is spent, the call THROWS an error whose name is
 *  `OverpassUnavailable` and whose `attempts` say what each server did. That is a different answer
 *  from an empty `elements` array: «OpenStreetMap has nothing here» and «OpenStreetMap could not be
 *  asked» must never reach the reader as the same thing (the drone planner, for one, prints
 *  「この経路は照合を行えていません」 for the second and nothing at all for the first).
 *
 *  ⚠ ONE EXPORT. The mirror list is published on it (`overpassQuery.mirrors`) because no other file
 *  may spell an Overpass endpoint — tests/nightly-deep-red-checks.test.mjs counts that from the
 *  sources, so another copy of the loop cannot come back quietly.
 */
import { jsonWithin, requestObserverOf } from './fetch-deadline.js';   /* the clock that also covers the body */

export const overpassQuery = (() => {
  /* the public OSM Overpass instances the app has always used, in the order it has always tried them */
  const MIRRORS = Object.freeze([
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ]);
  /* OpenHistoricalMap runs the same Overpass software over the historical database (one instance) */
  const OHM = Object.freeze(['https://overpass-api.openhistoricalmap.org/api/interpreter']);
  /* (own-fetch-relay) there is no public-CORS-proxy rung: it sent the whole query, as a GET, to a
     third party (corsproxy.io). Every Overpass mirror answers CORS itself. */
  const OVERPASS_DEFAULT_TIMEOUT_S = 180;   /* Overpass QL's own default for a query with no [timeout:] */
  const BODY_SLACK_MS = 5000;               /* see the header: observed 0.95 s for the largest answer */
  /* OSM upstream replicates minute diffs: hold a reply for one replication interval.
     Revisit if the upstream cadence changes. The reported base timestamp is the data version;
     the cache's age is measured separately, from the successful read. */
  const RETAIN_MS = 60_000;
  /* Per page, ~8 answers of the ~955 KB corridor in the header, less for UTF-16 text.
     Keep a fixed memory ceiling if ordinary payloads grow. */
  const RETAIN_BYTES = 8 * 1024 * 1024;

  const declaredMs = (q) => {
    const m = /\[timeout:(\d+)\]/.exec(String(q || ''));
    return (m ? +m[1] : OVERPASS_DEFAULT_TIMEOUT_S) * 1000;
  };
  const hostOf = (u) => { try { return new URL(u).host; } catch (_) { return String(u); } };
  const observedReasons = new Set(['http', 'parse', 'network', 'partial', 'invalid_payload', 'not_accepted']);
  const MAX_FAILURE_RECEIPTS = 4;  // a batch can fail for many distinct scopes; keep a bounded sample and the omitted count
  const inflight = new Map(), scopedInflight = new WeakMap(), hosts = new Map();
  const retained = new Map();
  let retainedBytes = 0;

  function baseTimestamp(value) {
    return typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value) && Number.isFinite(Date.parse(value)) ? value : null;
  }
  function withSupply(result, receipt, reused) {
    /* Keep the upstream JSON enumerable shape relied on by renderers and exports. */
    Object.defineProperty(result, 'supply', { value: Object.freeze({ ...receipt, reused }) });
    return result;
  }
  function dropRetained(key, entry) {
    retained.delete(key);
    retainedBytes -= entry.bytes;
  }
  function retain(key, json, receipt) {
    const bytes = 2 * (key.length + json.length);
    if (bytes > RETAIN_BYTES) return;
    const old = retained.get(key);
    if (old) dropRetained(key, old);
    retained.set(key, { json, receipt, bytes });
    retainedBytes += bytes;
    while (retainedBytes > RETAIN_BYTES) dropRetained(...retained.entries().next().value);
  }
  function readRetained(key, accept) {
    const entry = retained.get(key);
    if (!entry) return null;
    if (Date.now() - entry.receipt.observedAt >= RETAIN_MS) {
      dropRetained(key, entry);
      return null;
    }
    const result = JSON.parse(entry.json);
    if (accept) {
      try { if (!accept(result, 'mirror')) return null; }
      catch (_) { return null; }
    }
    retained.delete(key);
    retained.set(key, entry);
    return withSupply(result, entry.receipt, true);
  }

  function hostQueue(url) {
    const host = hostOf(url);
    if (!hosts.has(host)) hosts.set(host, { wait: [], running: false, timer: null, after: 0, responseMs: null });
    return hosts.get(host);
  }

  function schedule(queue, signal, deadline, job) {
    return new Promise((resolve, reject) => {
      const cancel = () => {
        const index = queue.wait.indexOf(task);
        if (index >= 0) queue.wait.splice(index, 1);
        if (!queue.wait.length) clearTimeout(queue.timer);
        reject(Object.assign(new Error('Overpass request cancelled'), { reason: 'aborted' }));
      };
      const advance = () => {
        if (queue.running || !queue.wait.length) return;
        clearTimeout(queue.timer);
        if (queue.after > Date.now()) { queue.timer = setTimeout(advance, queue.after - Date.now()); return; }
        queue.running = true;
        queue.wait.shift().run();
      };
      const run = async () => {
        signal?.removeEventListener('abort', cancel);
        const start = Date.now();
        try {
          const value = await job();
          const ms = Date.now() - start;
          queue.responseMs = queue.responseMs == null ? ms : (queue.responseMs * 3 + ms) / 4;
          resolve(value);
        } catch (error) {
          if (error?.status === 429) queue.after = Date.now() + (error.retryAfterMs ?? Math.max(1000, queue.responseMs || 0));
          reject(error);
        } finally {
          queue.running = false;
          advance();
        }
      };
      const task = { deadline, run };
      if (signal?.aborted) { cancel(); return; }
      signal?.addEventListener('abort', cancel, { once: true });
      /* Earliest deadline first. An older request moves ahead as its deadline
         approaches, and ties keep their arrival order. Running reads stay in flight. */
      const later = queue.wait.findIndex(entry => entry.deadline > deadline);
      if (later === -1) queue.wait.push(task);
      else queue.wait.splice(later, 0, task);
      advance();
    });
  }
  function addFailure(observation, receipt) {
    if (!observation) return;
    if (observation.failures.length < MAX_FAILURE_RECEIPTS) observation.failures.push(receipt);
    else observation.omittedFailures++;
  }
  function errorFor(attempts, why, receipt) {
    const cancelled = why === 'cancelled';
    const summary = attempts.map(a => a.host + ': ' + a.error).join('; ');
    const e = new Error(cancelled ? 'Overpass request cancelled' : 'Overpass did not answer — ' + (summary || why));
    e.name = cancelled ? 'AbortError' : 'OverpassUnavailable';
    e.attempts = attempts;
    if (receipt) e.observation = receipt;
    return e;
  }
  function failureText({ reason, status }) {
    return reason + (Number.isInteger(status) ? ' ' + status : '');
  }

  /* overpassQuery(q, opt) -> the parsed Overpass JSON
   *
   *   q               an Overpass QL query, ideally starting `[out:json][timeout:N];`
   *   opt.race        start every endpoint at once (patience 0) — for callers that have always raced
   *   opt.budgetMs    a caller whose reader cannot wait the query's declared time may LOWER the budget
   *   opt.accept(j, via)  a caller-specific test of whether an answer is usable (`via` is 'mirror');
   *                   false moves to the next endpoint
   *   opt.historical  ask OpenHistoricalMap's Overpass instead of OpenStreetMap's
   *   opt.signal      cancels all mirrors and attributes each POST to the originating operation
   *
   *   result.supply   a receipt with source, query, observed version and reuse status.
   *                   `query-response` means the server returned a JSON answer without a
   *                   partial-result remark. The query can deliberately limit its output.
   *
   * THROWS `OverpassUnavailable` (with `.attempts`) when nothing usable arrived. */
  function overpassQuery(q, opt = {}) {
    const { signal } = opt;
    if (signal?.aborted) return Promise.reject(errorFor([], 'cancelled'));
    const query = String(q);
    const readIdentity = [opt.historical ? 'openhistoricalmap-overpass' : 'osm-overpass', query];
    const readKey = JSON.stringify(readIdentity);
    const held = readRetained(readKey, opt.accept);
    if (held) return Promise.resolve(held);
    // Identical reads share within a receipt scope. Different turns keep their
    // own observations and still share the host queue.
    if (opt.accept) return execute(readIdentity, readKey, opt);
    const observer = requestObserverOf(signal);
    if (observer && !scopedInflight.has(observer)) scopedInflight.set(observer, new Map());
    const requests = observer ? scopedInflight.get(observer) : inflight;
    const key = JSON.stringify([readIdentity, opt.budgetMs ?? null, !!opt.race]);
    let shared = requests.get(key);
    if (!shared) {
      const ctl = new AbortController();
      shared = { ctl, clients: 0 };
      const done = () => { if (requests.get(key) === shared) requests.delete(key); };
      requests.set(key, shared);
      shared.promise = execute(readIdentity, readKey, { ...opt, signal: ctl.signal, observeSignal: signal }).finally(done);
    }
    return new Promise((resolve, reject) => {
      shared.clients++;
      const release = () => { signal?.removeEventListener('abort', cancel); shared.clients--; };
      const cancel = () => {
        release();
        if (!shared.clients) {
          if (requests.get(key) === shared) requests.delete(key);
          shared.ctl.abort();
        }
        reject(errorFor([], 'cancelled'));
      };
      signal?.addEventListener('abort', cancel, { once: true });
      shared.promise.then(result => {
        if (!signal?.aborted) { release(); resolve(result); }
      }, error => {
        if (!signal?.aborted) { release(); reject(error); }
      });
    });
  }

  function execute(readIdentity, readKey, opt) {
    const [source, query] = readIdentity;
    const body = 'data=' + encodeURIComponent(query);
    const targets = (opt.historical ? OHM : MIRRORS).map((u) => ({ url: u, via: 'mirror', init: { method: 'POST', body } }));
    const declared = declaredMs(query) + BODY_SLACK_MS;
    const budget = (+opt.budgetMs > 0) ? Math.min(+opt.budgetMs, declared) : declared;
    const patience = opt.race ? 0 : budget / targets.length;
    const accept = (typeof opt.accept === 'function') ? opt.accept : null;
    const signal = opt.signal, observeSignal = opt.observeSignal || signal, observation = requestObserverOf(observeSignal);
    if (signal?.aborted) return Promise.reject(errorFor([], 'cancelled'));
    // A changed acceptance callback can change the result independently of the query.
    const ledger = !accept && observation?.scope?.()?.ledger;
    const failureKey = JSON.stringify([readIdentity, budget, !!opt.race]);
    const previous = ledger?.upstreamFailure?.(failureKey);
    if (previous) {
      const attempts = previous.attempts.map(a => ({ ...a, error: failureText(a), ok: false }));
      const receipt = { source, allMirrorsFailed: true, reused: true, observedAt: previous.observedAt, attempts: previous.attempts.map(a => ({ ...a })) };
      addFailure(observation, receipt);
      return Promise.reject(errorFor(attempts, 'every endpoint failed', receipt));
    }
    const t0 = Date.now();
    const deadline = t0 + budget;

    return new Promise((resolve, reject) => {
      const attempts = [], ctls = [];
      let next = 0, running = 0, settled = false, hedge = null;
      const budgetTimer = setTimeout(() => fail('budget of ' + budget + ' ms spent', 'timeout'), budget);
      const cancel = () => fail('cancelled', 'aborted');
      signal?.addEventListener?.('abort', cancel, { once: true });
      const stop = () => {
        settled = true; clearTimeout(budgetTimer); if (hedge) clearTimeout(hedge);
        signal?.removeEventListener?.('abort', cancel);
        ctls.forEach((c) => { try { c && c.abort(); } catch (_) { /* already finished */ } });
      };
      function fail(why, pendingReason) {
        if (settled) return;
        attempts.forEach((a) => { if (!a.reason && !a.ok) { a.reason = pendingReason; a.error = why; } });
        stop();
        if (why === 'cancelled') { reject(errorFor(attempts, why)); return; }
        const allMirrorsFailed = attempts.length === targets.length && attempts.every(a => observedReasons.has(a.reason));
        const safeAttempts = attempts.map(({ host, reason, status }) => ({ host, reason, ...(Number.isInteger(status) && { status }) }));
        const receipt = { source, allMirrorsFailed, observedAt: Date.now(), reused: false, attempts: safeAttempts };
        if (allMirrorsFailed) ledger?.upstreamFailure?.(failureKey, receipt, budget);
        addFailure(observation, receipt);
        reject(errorFor(attempts, why, receipt));
      }
      function launch() {
        if (settled || next >= targets.length) return;
        const t = targets[next++];
        const c = (typeof AbortController === 'function') ? new AbortController() : null;
        ctls.push(c);
        const rec = { host: hostOf(t.url), startedMs: Date.now() - t0, error: null, ok: false };
        attempts.push(rec);
        running++;
        const queue = hostQueue(t.url), requestSignal = c?.signal || signal;
        schedule(queue, requestSignal, deadline, () => jsonWithin(t.url, Math.max(1, deadline - Date.now()),
          { ...t.init, signal: requestSignal }, { observationSignal: observeSignal, readIdentity }))
          .then((j) => {
            if (settled) return;
            if (j && String(j.remark || '').trim()) rec.reason = 'partial';
            else if (!j || !Array.isArray(j.elements)) rec.reason = 'invalid_payload';
            if (rec.reason) { rec.error = failureText(rec); return; }
            const osmBase = baseTimestamp(j.osm3s?.timestamp_osm_base);
            const areasBase = baseTimestamp(j.osm3s?.timestamp_areas_base);
            const version = osmBase ? Object.freeze({ osmBase, areasBase }) : null;
            /* Keep the server's payload before an acceptance hook can modify it. */
            const json = version ? JSON.stringify(j) : null;
            if (accept && !accept(j, t.via)) {
              rec.reason = 'not_accepted';
              rec.error = failureText(rec);
              return;
            }
            const observedAt = Date.now();
            const receipt = { source, query, endpoint: t.url, version, observedAt, completeness: 'query-response' };
            const result = withSupply(j, receipt, false);
            if (version) retain(readKey, json, receipt);
            rec.ok = true; rec.ms = observedAt - t0;
            stop(); resolve(result);
          })
          .catch((e) => {
            if (settled || rec.ok) return;
            const reason = e?.reason;
            rec.reason = observedReasons.has(reason) || reason === 'timeout' || reason === 'aborted' ? reason : 'unobserved';
            if (Number.isInteger(e?.status)) rec.status = e.status;
            rec.error = failureText(rec);
          })
          .then(() => {
            running--;
            if (settled) return;
            if (next < targets.length) { launch(); return; }   /* an observed failure: the next server, now */
            if (running === 0) fail('every endpoint failed', 'unobserved');
          });
        /* and if this one has not answered within its patience, the next one starts beside it */
        if (hedge) clearTimeout(hedge);
        const wait = opt.race || queue.responseMs == null ? patience : Math.min(patience, Math.max(250, queue.responseMs * 2));
        hedge = (next < targets.length) ? setTimeout(launch, wait) : null;
      }
      launch();
    });
  }
  overpassQuery.mirrors = MIRRORS;
  /* the SAME function, published for the files that are shaped as classic scripts (their node checks
     evaluate them with `new Function`, where an `import` cannot parse) — js/nominatim-gate.js does
     the same for the same reason. src/main.js imports this file so the publish exists at boot. */
  try { window.IntMapOverpass = overpassQuery; } catch (_) { /* non-browser (the node checks) */ }
  return overpassQuery;
})();
