#!/usr/bin/env node
/* ============================================================================
 *  IntMap · 本番で走っている「組み合わせ」を、綴りではなく中身で測る  (#R745)
 * ----------------------------------------------------------------------------
 *  IntMap は 3 つの独立した配備単位でできている。静的サイト（GitHub Pages）、Edge Functions
 *  （Supabase）、データベース（migration）。`main` が緑であることは、その 3 つが **同じ組み合わせ
 *  で動いている**ことを一度も意味していない。`npm test` はチェックアウトを測るのであって、配備
 *  された先を測らない。
 *
 *  ⚠ 実測 2026-09-16（この道具が最初に測った本番）:
 *    · Edge Functions **17 本のうち 7 本**が、リポジトリと違うソースで走っていた。
 *    · うち 3 本（その後撤去した旧・地域監視の関数と `news-ingest` `refresh-news`）は **Atlas の persona に
 *      `workspace` の段落が無い版**＝挙動そのものが違う。`ai-proxy` だけが新しい版だった。
 *    · 残りはラウンド番号の付け替えなど註だけの差で、それでも「配備されているのは古い版」である。
 *    · 一方 `ais-feed` は **1 バイトも違わなかった**——コミット時刻は「ソースのほうが新しい」と
 *      言っていたのに（下の ⚠⚠⚠）。
 *    · migration は local 7 本が remote に無く、remote 2 本が local に無い。
 *    · 静的サイトだけが一致していた（`build-info.json` の sha ＝ `origin/main`）。
 *
 *  ⚠⚠⚠ **時刻は配備の同一性を答えない。** この道具の最初の版はコミット時刻と `updated_at` を
 *  比べていて、17 本すべてを「ソースのほうが新しい」と報告した。そのうち実際に中身が違ったのは
 *  一部で、`ais-feed` のように完全に一致しているものまで赤く塗っていた。理由は 2 つあり、どちらも
 *  時刻では原理的に解けない: ① ラウンドの途中（merge の前）に worktree から deploy すると、
 *  正しく配備されていても「コミットのほうが新しい」に見える。② squash merge のコミット時刻は
 *  そのラウンドが**始まった**時刻ではない。だからここは **配備されたソースを実際に取り寄せて
 *  中身を突き合わせる**（`supabase functions download`）。時刻は文脈として印字するだけで、
 *  判定には一切使わない。
 *
 *      node scripts/release-state.mjs            # 3 面を測って表にする
 *      node scripts/release-state.mjs --json     # 同じものを JSON で
 *      node scripts/release-state.mjs --check    # 食い違いがあれば exit 1 / 測れなければ exit 2
 *      node scripts/release-state.mjs --web      # 面を指定（--web / --edge / --db, 併用可）
 *      node scripts/release-state.mjs --function who-don --check   # 指定した Edge Function を照合（複数指定可）
 *      node scripts/release-state.mjs --diff who-don   # その関数の実際の差分を出す
 *
 *  ⚠ これは **CI のゲートではない**（`npm test` に入れない）。3 面とも資格情報とネットワークを
 *  必要とし、CI のチェックアウトは detached な PR ref なので「main と一致しない」が正常な状態
 *  になる。CI が証明できることは `tests/process-release-state-checks.test.mjs (#R745)` が別に測る。
 *  ⚠ ただし **nightly の読み手はある**: `.github/workflows/supabase-deploy.yml` の drift job が
 *  main のチェックアウトで `--edge --db --check` を走らせ、exit 1（食い違い）も exit 2（測れない）も赤にする。
 *  ⚠ **「測れなかった」を「一致している」の代わりにしない。** 取得に失敗した面は `unknown` と
 *  して報告し、`--check` は exit 2 で終わる（`intmap-one-store-was-asked` の教訓）。
 *  ⚠ **名前を 1 つも手で書かない。** 関数の名簿は `supabase/functions/` の実体、Supabase の
 *  project ref は**出荷しているコードが使っている URL**（`src/vendor.js`）、Pages の URL は
 *  `origin` の remote から導出する。手で並べた一覧は、次に足されたものを黙って落とす。
 * ==========================================================================*/
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_URL } from '../supabase/functions/_shared/site-origin.js';
import { BUILD_INFO_FILE, CONTRACT_FILE, verifyReleaseFiles } from './lib/release-files.mjs';
import { repositorySource } from './lib/edge-source-body.mjs';

/* ---------------------------------------------------------------- 導出（手で書かない） */

/** `origin` の remote URL から GitHub Pages の公開 URL を導く。 */
export const pagesUrlFromRemote = (remote) => {
  const m = /github\.com[/:]([^/]+)\/(.+?)(?:\.git)?\s*$/.exec(String(remote || ''));
  return m ? `https://${m[1].toLowerCase()}.github.io/${m[2]}/` : null;
};

/** 出荷しているコードが実際に叩いている Supabase の project ref。 */
export const supabaseRefFrom = (vendorSource) => {
  const m = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(String(vendorSource || ''));
  return m ? m[1] : null;
};

/** Edge Function の名簿＝ディレクトリの実体。`_shared/` はライブラリであって関数ではない。 */
export const edgeRoster = (root) => {
  const dir = path.join(root, 'supabase/functions');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('_'))
    .map((e) => e.name)
    .sort();
};

/** `supabase functions list -o json` の出力を配列に。CLI は版によって更新案内を混ぜるので、
 *  配列そのものだけを取り出す。配列が無ければ throw する——「読めなかった」を「0 本」にしない。
 *  `scripts/supabase-deploy.mjs` の存在検査も同じものを読む（同じ判断を 2 か所に持たない）。 */
export const parseFunctionsList = (raw) => {
  const s = String(raw || '');
  const a = s.indexOf('['), b = s.lastIndexOf(']');
  if (a < 0 || b < a) throw new Error('supabase functions list printed no JSON array');
  const listed = JSON.parse(s.slice(a, b + 1));
  if (!Array.isArray(listed)) throw new Error('supabase functions list did not print an array');
  return listed;
};

/** `supabase migration list` の表を、local だけ / remote だけ / 両方に分ける。
 *  ⚠ 見出しと罫線と CLI の更新案内を落とす。行は `local | remote | time` の 3 欄で、
 *  片側が空欄のとき「もう片方にしか無い」。 */
export const parseMigrationTable = (text) => {
  const both = [], localOnly = [], remoteOnly = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const cells = raw.split('|').map((c) => c.trim());
    if (cells.length !== 3) continue;
    const [local, remote] = cells;
    const stamp = /^\d{14}$/;
    if (stamp.test(local) && stamp.test(remote)) both.push(local);
    else if (stamp.test(local) && !remote) localOnly.push(local);
    else if (!local && stamp.test(remote)) remoteOnly.push(remote);
  }
  return { both, localOnly, remoteOnly };
};

/* ---------------------------------------------------------------- 突き合わせ */

const walk = (dir, base = dir) => {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, base));
    else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out.sort();
};

/** 変更された行がすべてコメント（または空行）なら真。
 *  ⚠ これは**判定ではなく観察**である。「コメントだけなら配備しなくてよい」とは言わない
 *  ——配備されているのが古い版であることに変わりはない。読み手が優先順位を付けられるように
 *  述べるだけ。
 *  ⚠ **行の頭だけを見る**ので、ブロックコメントの途中の行（`⚠ …` で始まる続き）はコメントと
 *  判定できない。取り違える向きは片側だけ——「コメントだけ」と**言い足りない**ことはあっても、
 *  コードの違いを「コメントだけ」と呼ぶことはない。安全な側に倒してある。 */
export const commentsOnly = (diffText) => {
  const changed = String(diffText).split(/\r?\n/)
    .filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l))
    .map((l) => l.slice(1).trim());
  if (!changed.length) return false;
  return changed.every((l) => l === '' || l.startsWith('//') || l.startsWith('*') || l.startsWith('/*') || l.startsWith('*/'));
};

/** 配備されたファイル木とリポジトリの木を、1 ファイルずつ中身で比べる。
 *  ⚠ 歩くのは**配備された木**である。deploy が束ねるのは import で到達したものだけなので、
 *  リポジトリにしか無いファイル（到達されていない控えなど）は食い違いではない。 */
const eol = (buf) => {
  const text = buf.toString('utf8');
  return Buffer.from(text).equals(buf) ? text.replace(/\r\n/g, '\n') : null;
};
export const compareTrees = (deployedDir, repoRoot, git) => {
  const files = walk(deployedDir);
  return compareFiles(files.map(rel => [rel, path.join(deployedDir, rel)]), repoRoot, git);
};

function compareFiles(files, repoRoot, git, tracked = null) {
  const same = [], differs = [], missingInRepo = [];
  for (const [rel, a] of files) {
    const b = path.join(repoRoot, rel);
    if ((tracked && !tracked.has(rel)) || !existsSync(b)) { missingInRepo.push(rel); continue; }
    /* ⚠⚠⚠ 判定はバイトそのものに付ける。git は「何行動いたか」を飾るためだけに呼ぶ。
       この関数の最初の版は `git diff --numstat` の出力が空かどうかで一致を決めていて、
       渡された呼び出し側が失敗時に空文字列を返す作りだったため、**違っている 17 本すべてが
       「一致」として報告された**。「読めなかった」が「同じだ」の証拠として通る形は、
       上流でも自分の道具の中でも同じように壊れる（memory: intmap-one-store-was-asked）。 */
    const deployed = readFileSync(a), expected = readFileSync(b);
    if (deployed.equals(expected)) { same.push(rel); continue; }
    /* the same source checked out on Windows (CRLF) and on the CI runner (LF): every line «differs» and
       nothing does. Measured 2026-09-29: the nightly check said 20 of 20 functions differed, +N/-N on every
       whole file, while the same comparison on the deploying machine said 20 of 20 matched. The runtime reads
       the same program either way, so line endings are not a difference — anything else still is. */
    const normalized = eol(deployed);
    if (normalized != null && normalized === eol(expected)) { same.push(rel); continue; }
    const num = git(['diff', '--no-index', '--numstat', '--', a, b]);
    const [plus, minus] = String(num || '').split(/\s+/);
    const body = git(['diff', '--no-index', '-U0', '--', a, b]);
    differs.push({ file: rel, plus: Number(plus) || 0, minus: Number(minus) || 0, commentsOnly: commentsOnly(body) });
  }
  return { files: files.length, same, differs, missingInRepo };
}

/** 突き合わせの結果から、その 1 本についての判定を出す。
 *  ⚠ **0 ファイルは「一致」ではない**——取り寄せられなかったということ。ここを `differs.length`
 *  だけで決めると、取得に失敗した関数が緑になる。 */
export const edgeState = (cmp) =>
  !cmp || !cmp.files ? 'unknown'
    : cmp.differs.length || cmp.missingInRepo.length ? 'differs'
      : 'identical';

/* ---------------------------------------------------------------- 実行 */

/* A secret pasted through a terminal carries what the terminal added: Windows PowerShell 5.1 pipes a
   string to a native command with a trailing CRLF (and may lead with a BOM). Measured 2026-09-29: the
   Supabase API answered «Format is Authorization: Bearer …» for a token registered that way. The value is
   normalised once, here, before any `supabase` child process inherits it — and a value that still is not
   an access token is named by its SHAPE (length, prefix), never by its content. */
export const normalizeAccessToken = (raw) => String(raw ?? '').replace(/^﻿/, '').trim();
export const accessTokenShape = (t) => (/^sbp_[0-9a-f]{40}$/.test(t) ? null
  : `length ${t.length}, expected sbp_ + 40 hex`);
if (process.env.SUPABASE_ACCESS_TOKEN != null) {
  process.env.SUPABASE_ACCESS_TOKEN = normalizeAccessToken(process.env.SUPABASE_ACCESS_TOKEN);
  const bad = process.env.SUPABASE_ACCESS_TOKEN && accessTokenShape(process.env.SUPABASE_ACCESS_TOKEN);
  if (bad) console.error(`::warning::SUPABASE_ACCESS_TOKEN does not look like an access token (${bad})`);
}

/**
 * Child diagnostics go in a public CI artifact. Only fixed descriptions and validated
 * status codes leave this function. CLI output can contain URLs, paths, SQL and tokens.
 */
export function acquisitionDiagnostic(error, phase) {
  const text = [error?.stderr, error?.stdout].map(value => String(value || '')).join('\n');
  const code = error?.code;
  const http = /(?:HTTP(?: status)?[ :=]+|unexpected (?:download )?status[ :=]+|status code[ :=]+)([45]\d\d)\b/i.exec(text);
  const status = http ? Number(http[1]) : null;
  let reason = 'unclassified_cli_failure';
  if (code === 'ENOENT') reason = 'cli_not_found';
  else if (code === 'ETIMEDOUT') reason = 'cli_timeout';
  else if (status === 401 || status === 403 || /permission denied|unauthori[sz]ed|forbidden|access token not provided/i.test(text)) reason = 'authorization';
  else if (/\bUnsafeFunctionDownloadPathError\b/.test(text)) reason = 'unsafe_archive_path';
  else if (status === 404) reason = 'deployment_archive_not_found';
  else if (status === 429) reason = 'rate_limited';
  else if (status >= 500) reason = 'remote_service_error';
  else if (/timeout|deadline exceeded|connection refused|connection reset|network is unreachable|no such host|TLS handshake/i.test(text)) reason = 'transport';
  else if (/unzip|extract|tarball|archive|\.tar\.gz/i.test(text)) reason = 'archive_handling';
  else if (/unknown flag|unknown command/i.test(text)) reason = 'cli_usage';
  return { phase, reason, exitStatus: Number.isInteger(error?.status) ? error.status : null,
    signal: /^SIG[A-Z0-9]+$/.test(error?.signal ?? '') ? error.signal : null, httpStatus: status };
}

function unavailable(phase, reason, fields = {}) {
  return { state: 'unknown', why: reason, diagnostic: { phase, reason, ...fields } };
}

const ARGS = process.argv.slice(2);
const flag = (f) => ARGS.includes(f);
const valueOf = (f) => { const i = ARGS.indexOf(f); return i >= 0 ? ARGS[i + 1] : null; };

const run = (cmd, args, { cwd, allowFail = false, timeout = 180_000 } = {}) => {
  try {
    return execFileSync(cmd, args, { cwd, encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    if (allowFail) return e.stdout != null ? String(e.stdout).trim() : '';
    throw e;
  }
};

const ROOT = run('git', ['rev-parse', '--show-toplevel']);
/* 原本＝main worktree。Supabase の link 状態（`supabase/.temp/`）はそこにしか無いので、
   migration はそこを workdir にして訊く（原本の場所は `master-sync.mjs` と同じ導出——
   `--git-common-dir` が、どの worktree から呼ばれても原本の .git を名指す）。 */
const MASTER = path.dirname(run('git', ['-C', ROOT, 'rev-parse', '--path-format=absolute', '--git-common-dir']));
const git = (args, opts = {}) => run('git', ['-C', ROOT, ...args], { allowFail: opts.allowFail !== false });

const REF = supabaseRefFrom(existsSync(path.join(ROOT, 'src/vendor.js')) ? readFileSync(path.join(ROOT, 'src/vendor.js'), 'utf8') : '');
/* (domain-portable) the site's address is site-origin.js. It used to be derived from the git remote here,
   which is right only while the site has no domain of its own (the remote names the Pages address, and
   after a move that answers with a redirect). pagesUrlFromRemote stays: the test that keeps PAGES_URL
   honest compares the two. */
const PAGES = process.env.PROD_URL || SITE_URL;

const planes = ['web', 'edge', 'db'].filter((p) => flag('--' + p));
const WANT = planes.length ? new Set(planes) : new Set(['web', 'edge', 'db']);

/* --------- 面 1: 静的サイト */

const measureWeb = async () => {
  if (!PAGES) return { state: 'unknown', why: 'origin の remote から Pages の URL を導けなかった' };
  let info;
  try {
    const r = await fetch(new URL(BUILD_INFO_FILE, PAGES).href, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
    if (!r.ok) return unavailable('fetch_frontend_stamp', 'http_error', { httpStatus: r.status });
    info = await r.json();
  } catch (e) { return unavailable('fetch_frontend_stamp', e instanceof SyntaxError ? 'invalid_stamp' : 'transport'); }
  if (!/^[0-9a-f]{40}$/i.test(info?.sha)) return unavailable('read_frontend_stamp', 'invalid_commit');
  git(['fetch', '--quiet', 'origin', 'main']);
  const head = git(['rev-parse', '--verify', 'origin/main']);
  if (!head) return unavailable('resolve_main', 'reference_unavailable');
  /* ⚠ 「その commit をこのチェックアウトが持っているか」を先に訊く。持っていない commit を
     rev-list に渡すと落ちるので、距離は null（＝測れなかった）として報告する。 */
  const known = Boolean(git(['rev-parse', '--verify', '--quiet', `${info.sha}^{commit}`]));
  const behind = known ? Number(git(['rev-list', '--count', `${info.sha}..origin/main`]) || 0) : null;
  return {
    state: info.sha === head ? 'aligned' : 'behind',
    url: PAGES, sha: info.sha, ref: info.ref, runId: info.runId, builtAt: info.builtAt,
    head, behind,
    dataManifest: frontendDataVersion(info.sha, known),
    contract: await measureFrontendContract(info),
  };
};

// The public contract declares the expected server. The Edge and DB planes measure the server independently.
async function measureFrontendContract(info) {
  let response;
  try {
    response = await fetch(new URL(CONTRACT_FILE, PAGES), { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  } catch { return unavailable('fetch_frontend_contract', 'transport'); }
  if (!response.ok) return unavailable('fetch_frontend_contract', 'http_error', { httpStatus: response.status });
  let contract;
  try {
    contract = await response.json();
    verifyReleaseFiles(contract, info);
  } catch { return unavailable('read_frontend_contract', 'invalid_or_mismatched_contract'); }
  const { head, migrationHead, roster, clientRequires } = contract.server;
  return { state: 'declared', sha: contract.sha, head, migrationHead, roster, clientRequires };
}

/* Version of the manifest pinned by the observed frontend commit. This only identifies
 * the declared bundle versions. Asset bytes and upstream freshness have their own receipts. */
function frontendDataVersion(sha, known) {
  if (!known) return { state: 'unknown', reason: 'frontend_commit_unavailable' };
  const manifest = git(['show', sha + ':data-assets.json']);
  if (!manifest) return { state: 'unknown', reason: 'manifest_unavailable' };
  try {
    const data = JSON.parse(manifest);
    if (!data.sets || typeof data.sets !== 'object') return { state: 'unknown', reason: 'invalid_manifest' };
    return { state: 'declared', gitBlob: git(['rev-parse', sha + ':data-assets.json']) || null,
      sets: Object.fromEntries(Object.entries(data.sets).map(([id, row]) => [id, row.sha256 ?? null])) };
  } catch { return { state: 'unknown', reason: 'invalid_manifest' }; }
}

/* --------- 面 2: Edge Functions */

const downloadFunction = (slug, dest) => run('supabase', ['functions', 'download', slug, '--project-ref', REF, '--workdir', dest, '--use-api'], { timeout: 120_000 });

async function acquireFunction(slug, dest, expectedVersion) {
  try {
    downloadFunction(slug, dest);
    const base = path.join(dest, 'supabase/functions');
    return { basis: 'cli', root: path.join(ROOT, 'supabase/functions'), entries: walk(base).map(rel => [rel, path.join(base, rel)]) };
  } catch (error) {
    const diagnostic = acquisitionDiagnostic(error, 'download_edge_source');
    const token = process.env.SUPABASE_ACCESS_TOKEN;
    if (!token || !['unsafe_archive_path', 'archive_handling'].includes(diagnostic.reason)) return { diagnostic };
  }

  const phase = 'read_edge_source_body';
  const url = new URL('/v1/projects/' + encodeURIComponent(REF) + '/functions/' + encodeURIComponent(slug), 'https://api.supabase.com');
  const get = (address, accept) => fetch(address, { redirect: 'error', signal: AbortSignal.timeout(120_000),
    headers: { authorization: 'Bearer ' + process.env.SUPABASE_ACCESS_TOKEN, accept } });
  let response, source;
  try {
    response = await get(url.href + '/body', 'multipart/form-data');
    if (!response.ok) return { diagnostic: { phase, reason: 'http_error', httpStatus: response.status } };
    const bytes = Buffer.from(await response.arrayBuffer());
    try { source = repositorySource(response.headers.get('content-type') || '', bytes, slug); }
    catch (error) { return { diagnostic: { phase, reason: error.message } }; }
    if (expectedVersion != null) {
      const after = await get(url, 'application/json');
      if (!after.ok) return { diagnostic: { phase, reason: 'version_check_failed', httpStatus: after.status } };
      if ((await after.json()).version !== expectedVersion) return { diagnostic: { phase, reason: 'deployment_changed_during_read' } };
    }
  } catch { return { diagnostic: { phase, reason: 'transport' } }; }
  try {
    const tracked = new Set(git(['ls-files', '-z'], { allowFail: false }).split('\0'));
    const entries = [...source].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([rel, bytes], index) => {
      // Only a locally assigned filename is written. The response supplies bytes and the comparison key.
      const file = path.join(dest, 'source-' + index);
      writeFileSync(file, bytes, { flag: 'wx' });
      return [rel, file];
    });
    return { basis: 'management_api', root: ROOT, entries, tracked };
  } catch { return { diagnostic: { phase, reason: 'source_staging_failed' } }; }
}

const measureEdge = async (selected = []) => {
  const all = edgeRoster(ROOT);
  const roster = selected.length ? selected : all;
  if (!REF) return { state: 'unknown', why: 'src/vendor.js から Supabase の project ref を読めなかった', roster };
  let listed, listOutput;
  try {
    /* ⚠ `-o json` を明示する。実測 2026-09-25（CLI 2.106.0）: 旗が無いときの形式は CLI が
       「エージェントの中から呼ばれたか」を環境変数で推測して決める——Claude Code の中では JSON、
       `--agent no`（＝GitHub Actions の nightly）では表を出す。表からは配列が取れないので、
       nightly は毎晩「測れなかった」になるところだった。 */
    listOutput = run('supabase', ['functions', 'list', '--project-ref', REF, '-o', 'json'], { cwd: ROOT });
  } catch (error) {
    const diagnostic = acquisitionDiagnostic(error, 'list_edge_functions');
    return { ...unavailable(diagnostic.phase, diagnostic.reason, diagnostic), roster };
  }
  try { listed = parseFunctionsList(listOutput); }
  catch { return { ...unavailable('parse_edge_function_list', 'invalid_cli_output'), roster }; }

  const deployed = new Map(listed.map((f) => [f.slug || f.name, f]));
  const tmp = mkdtempSync(path.join(tmpdir(), 'intmap-release-'));
  const rows = [];
  try {
    for (const slug of roster) {
      const meta = deployed.get(slug);
      if (!meta) { rows.push({ slug, state: 'not-deployed' }); continue; }
      /* ⚠ 1 本ずつ別の workdir へ落とす。同じ木へ重ねると、あとから落とした関数の `_shared/` が
         前の関数のものを上書きし、比較が「別の関数について」の答えになる。 */
      const dest = path.join(tmp, slug);
      mkdirSync(dest, { recursive: true });
      const timestamp = new Date(meta.updated_at);
      const deployment = { slug, version: meta.version ?? null, updatedAt: Number.isFinite(+timestamp) ? timestamp.toISOString() : null, verifyJwt: meta.verify_jwt };
      const acquired = await acquireFunction(slug, dest, deployment.version);
      if (acquired.diagnostic) {
        const { diagnostic } = acquired;
        rows.push({ ...deployment, ...unavailable(diagnostic.phase, diagnostic.reason, diagnostic) });
        continue;
      }
      let cmp, sourceSha256;
      try {
        cmp = compareFiles(acquired.entries, acquired.root, git, acquired.tracked);
        if (acquired.entries.length) {
          const entries = acquired.entries.map(([name, file]) => [name, createHash('sha256').update(readFileSync(file)).digest('hex')]);
          sourceSha256 = createHash('sha256').update(JSON.stringify(entries)).digest('hex');
        }
      } catch (error) {
        const diagnostic = acquisitionDiagnostic(error, 'read_or_compare_edge_source');
        rows.push({ ...deployment, ...unavailable(diagnostic.phase, diagnostic.reason, diagnostic) });
        continue;
      }
      rows.push({
        ...deployment, sourceSha256, sourceBasis: acquired.basis,
        ...(cmp.files ? { state: edgeState(cmp) } : unavailable('locate_downloaded_edge_source', 'empty_source_tree')),
        ...cmp,
      });
    }
    for (const [slug] of deployed) if (!selected.length && !all.includes(slug)) rows.push({ slug, state: 'not-in-repo' });
  } finally { rmSync(tmp, { recursive: true, force: true }); }

  const bad = rows.filter((r) => r.state === 'differs' || r.state === 'not-deployed' || r.state === 'not-in-repo');
  const unknown = rows.filter((r) => r.state === 'unknown');
  return { state: bad.length ? 'drift' : unknown.length ? 'unknown' : 'aligned', rows, ref: REF };
};

/* --------- 面 3: データベース */

const measureDb = () => {
  /* link は原本にしか無い。ここだけ cwd を原本へ向ける。 */
  let text;
  try { text = run('supabase', ['migration', 'list', '--linked', '--workdir', MASTER], { timeout: 180_000 }); }
  catch (error) {
    const diagnostic = acquisitionDiagnostic(error, 'read_db_migrations');
    return unavailable(diagnostic.phase, diagnostic.reason, diagnostic);
  }
  const t = parseMigrationTable(text);
  const applied = [...t.both, ...t.remoteOnly].sort();
  if (!applied.length && !t.localOnly.length) return unavailable('parse_db_migrations', 'no_migration_rows');
  return { state: t.localOnly.length || t.remoteOnly.length ? 'drift' : 'aligned', ...t,
    appliedHead: applied.at(-1) ?? null, appliedSha256: createHash('sha256').update(applied.join('\n')).digest('hex'),
    basis: 'migration_history' };
};

/* --------- --diff <slug>: 1 本の実際の差分 */

const showDiff = async (slug) => {
  if (!REF) { console.error('project ref を読めない'); process.exit(2); }
  const tmp = mkdtempSync(path.join(tmpdir(), 'intmap-release-'));
  try {
    mkdirSync(path.join(tmp, slug), { recursive: true });
    const source = await acquireFunction(slug, path.join(tmp, slug));
    if (source.diagnostic) {
      console.error('Edge source unmeasured (' + source.diagnostic.reason + ')');
      process.exitCode = 2;
      return;
    }
    for (const [rel, a] of source.entries) {
      const b = path.join(source.root, rel);
      console.log(`\n--- 配備 ${rel}\n+++ リポジトリ ${rel}`);
      if ((source.tracked && !source.tracked.has(rel)) || !existsSync(b)) console.log('  （リポジトリに無い）');
      else console.log(git(['diff', '--no-index', '--', a, b]) || '  （一致）');
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
};

/* --------- 印字 */

const mark = { aligned: '✓', identical: '✓', behind: '⚠', drift: '⚠', differs: '⚠', 'not-deployed': '⚠', 'not-in-repo': '⚠', unknown: '?' };

const report = (r) => {
  console.log('\nIntMap · 本番で走っている組み合わせ\n');
  if (r.web) {
    const w = r.web;
    console.log(`  ${mark[w.state] || '?'} 静的サイト   ${w.state === 'unknown' ? w.why : `${w.sha?.slice(0, 8)} (${w.builtAt})`}`);
    if (w.state === 'behind') console.log(`      origin/main ${w.head?.slice(0, 8)} より ${w.behind ?? '?'} コミット遅れている`);
    if (w.state === 'aligned') console.log(`      origin/main と同じ commit`);
    if (w.contract?.state === 'declared') console.log(`      配備契約 · server ${w.contract.head?.slice(0, 8) ?? '-'} · migration ${w.contract.migrationHead ?? '-'}`);
    if (w.contract?.state === 'unknown') console.log(`      ? 配備契約 · ${w.contract.why}`);
  }
  if (r.edge) {
    const e = r.edge;
    if (e.state === 'unknown' && e.why) console.log(`  ? Edge        ${e.why}`);
    else {
      const bad = e.rows.filter((x) => x.state !== 'identical');
      const unobserved = bad.filter(x => x.state === 'unknown').length;
      console.log(`  ${mark[e.state] || '?'} Edge        一致 ${e.rows.length - bad.length} · 差分 ${bad.length - unobserved} · 判定不能 ${unobserved}`);
      for (const x of bad) {
        const d = (x.differs || []).map((f) => `${f.file} (+${f.plus}/-${f.minus}${f.commentsOnly ? '・コメントのみ' : ''})`).join(', ');
        console.log(`      ${mark[x.state] || '?'} ${x.slug.padEnd(16)} ${x.state}${x.version ? ` v${x.version}` : ''}${d ? ' · ' + d : ''}${x.why ? ' · ' + x.why : ''}`);
      }
    }
  }
  if (r.db) {
    const d = r.db;
    if (d.state === 'unknown') console.log(`  ? データベース ${d.why}`);
    else {
      console.log(`  ${mark[d.state] || '?'} データベース ${d.both.length} 本が両側・local だけ ${d.localOnly.length} 本・remote だけ ${d.remoteOnly.length} 本`);
      if (d.localOnly.length) console.log(`      local のみ:  ${d.localOnly.join(' ')}`);
      if (d.remoteOnly.length) console.log(`      remote のみ: ${d.remoteOnly.join(' ')}`);
    }
  }
  console.log('');
};

const main = async () => {
  const diffSlug = valueOf('--diff');
  const selected = [...new Set(ARGS.flatMap((arg, i) => arg === '--function' ? [ARGS[i+1]] : []))];
  const roster = edgeRoster(ROOT);
  const unknown = [...selected, ...(flag('--diff') ? [diffSlug] : [])].filter(slug => !roster.includes(slug));
  if (unknown.length) {
    console.error('Unknown Edge Function: ' + unknown.map(slug => slug || '(missing name)').join(', '));
    process.exitCode = 2;
    return;
  }
  if (diffSlug) { await showDiff(diffSlug); return; }

  const out = { observation: { schema: 'intmap-release-observation/1', startedAt: new Date().toISOString(), comparisonCommit: git(['rev-parse', 'HEAD']) || null } };
  const defaultFaces = !selected.length;
  if (flag('--observe-web') || (WANT.has('web') && (defaultFaces || flag('--web')))) out.web = await measureWeb();
  if (selected.length || WANT.has('edge')) out.edge = await measureEdge(selected);
  if (WANT.has('db') && (defaultFaces || flag('--db'))) out.db = measureDb();

  out.observation.finishedAt = new Date().toISOString();
  if (flag('--json')) console.log(JSON.stringify(out, null, 2));
  else report(out);

  if (!flag('--check')) return;
  const { web, ...other } = out;
  process.exitCode = flag('--observe-web') && !WANT.has('web') ? verificationExit(other) : verificationExit(out);
};

export function verificationExit(out) {
  const states = Object.entries(out).filter(([plane]) => ['web', 'edge', 'db'].includes(plane)).map(([, report]) => report.state);
  if (states.some(state => state !== 'aligned' && state !== 'unknown')) return 1;
  return states.includes('unknown') ? 2 : 0;
}

/* ⚠ import されたときは何も走らせない。上の純関数（`compareTrees` ほか）は検査が import して
   直に測るもので、その import が本番へ 17 回の取得を始めては困る。 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
