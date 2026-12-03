#!/usr/bin/env node
/* ============================================================================
 *  IntMap · scripts/work-state.mjs — 作業の状態を、製品とセッションの外に置く (agent-handoff)
 * ----------------------------------------------------------------------------
 *  「Codex に『Claude Code の続きをやって』と一言送るだけで、完全に引き継げるように。」
 *
 *  MEASURED 2026-12-03: a coordinating Claude Code session hit its 5-hour limit while ~20 child
 *  sessions were working. Codex was asked to help and had to dig the state out of 16 transcripts;
 *  it started 8 of them twice, left its results as local commits plus memos in a folder of its own
 *  (Documents\Codex\…\claude-handoff\*.md), and wrote its hand-over into the parent's side-session
 *  notes — which nothing on the Claude Code side reads. It was read only because the user said so.
 *  The state of a piece of work lived inside one product's conversation, and a conversation is
 *  exactly the thing that stops when the limit is hit.
 *
 *  So the state of every piece of work is a FILE, one per slug, in the one place both products
 *  already read and write: next to the shared memory (`agent-memory.mjs --path`), i.e. outside
 *  OneDrive (the master is never written), outside every worktree (it outlives `worktree.mjs done`
 *  and a cleaned-up work place), and already a writable root for Codex (`codex-setup.mjs`).
 *
 *      node scripts/work-state.mjs                    # 進行中の作業を全部（誰が持つか・動いているか・二重起動の禁止）
 *      node scripts/work-state.mjs show <slug>        # 1 本の全部（指示の全文・決定・済み・次の一手・待ち・差分）
 *      node scripts/work-state.mjs resume <slug>      # show して、自分が保持者になる（続きをやる側が最初に打つ）
 *      node scripts/work-state.mjs save [<slug>] …    # 手を進めたら書く（slug は branch feat/<slug> から）
 *      node scripts/work-state.mjs ack <slug>         # 補助の変更を確かめた、と記録する（元の担当が打つ）
 *      node scripts/work-state.mjs done <slug>        # 終わった（worktree.mjs done が自分で呼ぶ）
 *
 *  save の項目（何度でも・追記）:
 *      --purpose <文>  --instructions-file <path> | --instructions-stdin   --decision <文>  --done <文>
 *      --next <文>  --wait <kind:ref 説明>  --unwait <ref>  --parent <slug|セッション ID>  --role coordinator|worker
 *      --as claude|codex  --session <ID>   （製品とセッションは環境から取る。取れないときだけ渡す）
 *
 *  ⚠ WHAT IS STORED AND WHAT IS MEASURED ARE KEPT APART. Branch, HEAD, uncommitted files and the
 *  commits ahead of origin/main are read from the worktree each time it is shown (a stored copy
 *  would be stale by the next commit); the stored `snapshot` is only what was last seen, kept so
 *  the record still says something after the worktree is gone.
 *  ⚠ NOTHING HERE DECIDES FOR THE AGENT. It records who holds a piece of work and says who else
 *  touched it; it does not refuse a takeover (the user asked for one) and it does not merge.
 *  Reviewing an assistant's commits before taking them is the rule in .agents/rules/agent-handoff.md.
 * ==========================================================================*/
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { memoryDir } from './agent-memory.mjs';

const SCHEMA = 1;
export const PRODUCTS = ['claude', 'codex'];
const LABEL = { claude: 'Claude Code', codex: 'Codex', unknown: '不明な製品' };

const git = (cwd, args, { raw = false } = {}) => {
  try { const out = execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); return raw ? out : out.trim(); }
  catch { return null; }
};

/* The master — the derivation master-sync.mjs and agent-memory.mjs use, so every worktree agrees. */
export function masterOf(cwd = process.cwd()) {
  const common = git(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  return common ? path.resolve(path.dirname(common)) : null;
}

/* Next to the memory store: <home>/.claude/projects/<key>/handoff. Same owner, same lifetime. */
export function handoffDir(master = masterOf(), env = process.env) {
  if (env.INTMAP_WORK_STATE_DIR) return env.INTMAP_WORK_STATE_DIR;
  const mem = master ? memoryDir(master) : null;
  return mem ? path.join(path.dirname(mem), 'work-state') : null;
}

/* Who is writing. The product is read from what each product sets in its own shell
   (Claude Code: CLAUDECODE / CLAUDE_CODE_SESSION_ID; Codex: CODEX_THREAD_ID / CODEX_SANDBOX…);
   `--as` wins, and when neither says, the answer is «unknown» rather than a guess. */
export function whoAmI(env = process.env, flags = {}) {
  let product = flags.as || null;
  if (!product) {
    if (env.CLAUDECODE === '1' || env.CLAUDE_CODE_SESSION_ID) product = 'claude';
    else if (Object.keys(env).some((k) => /^CODEX_(THREAD_ID|SANDBOX|SESSION)/.test(k)) || /codex/i.test(env.AI_AGENT || '')) product = 'codex';
    else product = 'unknown';
  }
  const session = flags.session
    || (product === 'claude' ? env.CLAUDE_CODE_HOST_SESSION_ID || env.CLAUDE_CODE_SESSION_ID : env.CODEX_THREAD_ID || env.CODEX_SESSION_ID)
    || null;
  const pid = product === 'claude' && env.CLAUDE_PID ? Number(env.CLAUDE_PID) : null;
  return { product, session, pid };
}

const fileOf = (dir, slug) => path.join(dir, 'work', `${slug}.json`);

export function readWork(dir, slug) {
  try { return JSON.parse(readFileSync(fileOf(dir, slug), 'utf8')); } catch { return null; }
}

export function listWorks(dir) {
  const d = path.join(dir || '', 'work');
  if (!dir || !existsSync(d)) return [];
  return readdirSync(d).filter((f) => f.endsWith('.json'))
    .map((f) => { try { return JSON.parse(readFileSync(path.join(d, f), 'utf8')); } catch { return null; } })
    .filter(Boolean);
}

/* write-then-rename: a reader never sees half a file, and two writers lose at most one field update
   (the later rename wins), never the file. */
function writeWork(dir, w) {
  mkdirSync(path.join(dir, 'work'), { recursive: true });
  const f = fileOf(dir, w.slug);
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(w, null, 2) + '\n');
  renameSync(tmp, f);
  return w;
}

const now = () => new Date().toISOString();
const by = (me) => ({ product: me.product, session: me.session });

function blank(slug, me) {
  return {
    schema: SCHEMA, slug, state: 'active', purpose: '', role: 'worker', parent: null,
    owner: { ...by(me), since: now() }, holder: { ...by(me), pid: me.pid, since: now() },
    branch: `feat/${slug}`, worktree: null,
    instructions: [], decisions: [], done: [], next: null, waiting: [], events: [], acks: {},
    snapshot: null, createdAt: now(), updatedAt: now(),
  };
}

/* What the worktree says right now. Null fields mean «could not be read», never «nothing». */
/* Asynchronous, so a list of thirty worktrees is measured side by side (measured 2026-12-03: ~0.5 s each in series). */
const gitAsync = (cwd, args) => new Promise((ok) => execFile('git', args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (e, out) => ok(e ? null : out)));
export async function measure(worktree) {
  if (!worktree || !existsSync(worktree)) return { exists: false };
  const t = (s) => (s == null ? null : s.trim());
  const [head, branch, porcelain, shortstat, ahead] = await Promise.all([
    gitAsync(worktree, ['rev-parse', '--short', 'HEAD']).then(t),
    gitAsync(worktree, ['rev-parse', '--abbrev-ref', 'HEAD']).then(t),
    gitAsync(worktree, ['status', '--porcelain']),   /* untrimmed: the first line's leading status column is data */
    gitAsync(worktree, ['diff', '--shortstat', 'HEAD']).then(t),
    gitAsync(worktree, ['log', '--format=%h %s', 'origin/main..HEAD']).then(t),
  ]);
  const dirty = porcelain == null ? null : porcelain.split('\n').filter(Boolean);
  return {
    exists: true, head, branch,
    dirty: dirty ? dirty.length : null, dirtyFiles: dirty ? dirty.slice(0, 8).map((l) => l.slice(3)) : [],
    shortstat: shortstat || '', ahead: ahead == null ? null : ahead.split('\n').filter(Boolean),
  };
}

const snap = (m) => (m.exists ? { at: now(), head: m.head, dirty: m.dirty, shortstat: m.shortstat, ahead: (m.ahead || []).length } : null);

/* A worktree on a feat/ branch with no state file is still work in progress — the list shows it
   from git, so a session that never wrote a record is not invisible to whoever continues. */
function worktreesOf(master) {
  const out = git(master, ['worktree', 'list', '--porcelain']);
  if (!out) return [];
  return out.split(/\r?\n\r?\n/).map((b) => {
    const p = (b.match(/^worktree (.+)$/m) || [])[1];
    const br = (b.match(/^branch refs\/heads\/(.+)$/m) || [])[1];
    return p && br ? { path: path.resolve(p), branch: br } : null;
  }).filter(Boolean);
}

export function slugFromBranch(branch) { return (String(branch || '').match(/^feat\/(.+)$/) || [])[1] || null; }

/* ── the facts a reader needs that no single field holds ─────────────────────────────────── */

/* Changes by someone other than the owner's product since the owner last said it had looked. */
export function foreignChanges(w) {
  const owner = w.owner?.product;
  if (!owner) return [];
  const seen = w.acks?.[owner]?.at || w.owner.since || '';
  return (w.events || []).filter((e) => e.by?.product && e.by.product !== owner && e.at > seen);
}

/* signal 0 asks the OS whether the pid exists without touching it (EPERM = exists, owned by someone else).
   ⚠ Not tasklist/CIM: measured 2026-12-03 under load, `tasklist` took 11.6 s and the CIM listing failed outright. */
export function pidAlive(pid) {
  if (!pid) return null;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/* the queue's directory now, and where it was until 2026-12-03 (sessions on older branches still queue there) */
async function queueDirs() {
  const dirs = [];
  try { dirs.push((await import('./heavy-lock.mjs')).LOCK_DIR); } catch { /* no queue module */ }
  if (process.env.LOCALAPPDATA) dirs.push(path.join(process.env.LOCALAPPDATA, 'intmap-locks', 'heavy'));
  return [...new Set(dirs)];
}

/* Running = something is executing for this work right now: a heavy-lock ticket of a live process whose cwd
   is in the worktree, or a process whose command line names it (scripts/lib/worktree-processes.mjs). */
async function running(works) {
  const res = new Map(works.map((w) => [w.slug, { tickets: 0, processes: null }]));
  const inside = (p, w) => w.worktree && (path.resolve(p).toLowerCase() + path.sep).startsWith(path.resolve(w.worktree).toLowerCase() + path.sep);
  for (const dir of await queueDirs()) {
    let names = [];
    try { names = readdirSync(dir); } catch { continue; }
    for (const f of names) {
      if (!/^t-.*\.json$/.test(f)) continue;
      let t; try { t = JSON.parse(readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
      if (!t?.cwd || !pidAlive(t.pid)) continue;
      for (const w of works) if (inside(t.cwd, w)) res.get(w.slug).tickets++;
    }
  }
  try {
    const { listProcesses, processesUsing } = await import('./lib/worktree-processes.mjs');
    const list = listProcesses();
    for (const w of works) if (w.worktree && existsSync(w.worktree)) res.get(w.slug).processes = processesUsing(w.worktree, list).length;
  } catch { /* the process list could not be read — said as «読めなかった», not as zero */ }
  for (const w of works) res.get(w.slug).holderAlive = pidAlive(w.holder?.pid);
  return res;
}

const ago = (iso) => {
  if (!iso) return '?';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 60 ? `${m} 分前` : m < 2880 ? `${Math.round(m / 60)} 時間前` : `${Math.round(m / 1440)} 日前`;
};
const who = (p) => (p ? `${LABEL[p.product] || p.product}${p.session ? ` ${p.session}` : ''}` : '?');

/* ── brief: what worktree.mjs status --brief prints, i.e. what the SessionStart hook says ──────
   ONLY what needs someone (the rule of that hook: a line that is always there is a line nobody
   reads). Two things qualify: an assistant changed a work its owner has not looked at since, and
   the work this session stands in is held by someone else. */
export function briefLines(master, { here = process.cwd(), me = whoAmI() } = {}) {
  const dir = handoffDir(master);
  const works = listWorks(dir).filter((w) => w.state === 'active');
  const lines = [];
  const touched = works.map((w) => ({ w, f: foreignChanges(w) })).filter((x) => x.f.length);
  if (touched.length) {
    const words = touched.slice(0, 4).map(({ w, f }) => {
      const prods = [...new Set(f.map((e) => LABEL[e.by.product] || e.by.product))].join('・');
      return `${w.slug}（${prods}・${f.length} 件）`;
    });
    lines.push(`⚠ 補助が触り、担当が未確認の作業: ${words.join(' / ')}${touched.length > 4 ? ` ほか ${touched.length - 4} 本` : ''}`
      + '  → node scripts/work-state.mjs show <slug> で中身を確かめ、取り込んだら ack <slug>（.agents/rules/agent-handoff.md）');
  }
  const mine = slugFromBranch(git(here, ['rev-parse', '--abbrev-ref', 'HEAD']));
  const cur = mine && works.find((w) => w.slug === mine);
  if (cur) {
    const h = cur.holder;
    const other = h && (h.product !== me.product || (me.session && h.session && h.session !== me.session));
    if (other && h.product !== me.product) {
      lines.push(`⚠ この作業 ${mine} の保持者は ${who(h)}（${ago(h.since)}から）。次の一手: ${cur.next?.text || '未記入'}  → node scripts/work-state.mjs resume ${mine}`);
    }
  }
  return lines;
}

/* ── list ──────────────────────────────────────────────────────────────────────────────────── */
async function list(master, me, all) {
  const dir = handoffDir(master);
  const records = listWorks(dir);
  const bySlug = new Map(records.map((w) => [w.slug, w]));
  const wts = worktreesOf(master);
  /* every worktree on a feat/ branch that has no record still appears, read from git */
  for (const t of wts) {
    const slug = slugFromBranch(t.branch);
    if (!slug) continue;
    const w = bySlug.get(slug);
    if (w) { if (!w.worktree) w.worktree = t.path; } else bySlug.set(slug, { slug, state: 'active', worktree: t.path, branch: t.branch, unrecorded: true, events: [] });
  }
  const works = [...bySlug.values()].filter((w) => all || w.state === 'active')
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  /* a few worktrees at a time: each measure is five git processes, and the machine is usually busy */
  const measures = new Map();
  for (let i = 0; i < works.length; i += 6) {
    const part = works.slice(i, i + 6);
    (await Promise.all(part.map((w) => measure(w.worktree)))).forEach((m, k) => measures.set(part[k].slug, m));
  }
  const run = await running(works);

  console.log(`IntMap · 進行中の作業 ${works.length} 本（状態の置き場 ${dir}）`);
  console.log(`いま読んでいるのは ${who(me)}${me.product === 'unknown' ? '  ⚠ 製品が分からない——書くときは --as codex|claude' : ''}\n`);
  const kids = new Map();
  const ready = [];
  for (const w of works) if (w.parent) kids.set(w.parent, [...(kids.get(w.parent) || []), w.slug]);
  for (const w of works) {
    const r = run.get(w.slug);
    const m = measures.get(w.slug);
    const busy = r.tickets || r.processes;
    const sameProductHolder = w.holder && w.holder.product === me.product && w.holder.session && me.session && w.holder.session !== me.session;
    const flag = busy ? '⛔ 二重に起動しない（いま実行中のものがある。終わるのを待つ）'
      : sameProductHolder ? `⛔ 二重に起動しない（同じ ${LABEL[me.product]} の別セッションが保持中。そちらで続ける）`
        : w.state === 'done' ? '済み' : '続けられる';
    if (flag === '続けられる') ready.push(w);
    console.log(`■ ${w.slug}${w.role === 'coordinator' ? '（調整役）' : ''}${w.parent ? `  親: ${w.parent}` : ''}${kids.get(w.slug) ? `  子: ${kids.get(w.slug).join(' ')}` : ''}`);
    if (w.unrecorded) console.log('    状態ファイル無し（git から見えた worktree。目的と次の一手は記録されていない）');
    else {
      console.log(`    目的      ${w.purpose || '未記入'}`);
      console.log(`    担当      ${who(w.owner)}   保持者 ${who(w.holder)}（${ago(w.holder?.since)}から）   最終更新 ${ago(w.updatedAt)}`);
    }
    console.log(`    動作      ${busy ? `動いている（重い処理の待ち行列 ${r.tickets}・この worktree を名指すプロセス ${r.processes ?? '?'}）` : `止まっている（この worktree で実行中のものは見えない${r.processes == null ? '。ただしプロセス一覧は読めなかった——待ち行列だけで判定' : ''}）`}`
      + (r.holderAlive == null ? '' : `・保持者のプロセス ${r.holderAlive ? '生存' : '終了'}`));
    console.log(`    判定      ${flag}`);
    if (m.exists) console.log(`    worktree  ${w.worktree}  [${m.branch} ${m.head}]  未コミット ${m.dirty ?? '?'} 件・main より先 ${m.ahead ? m.ahead.length : '?'} commit`);
    else if (w.worktree) console.log(`    worktree  ${w.worktree}（もう無い）${w.snapshot ? `  最後に見た状態: ${w.snapshot.head}・未コミット ${w.snapshot.dirty}` : ''}`);
    if (w.next) console.log(`    次の一手  ${w.next.text}`);
    for (const x of w.waiting || []) console.log(`    待ち      ${x.kind}:${x.ref}  ${x.what || ''}`);
    const f = foreignChanges(w);
    if (f.length) console.log(`    ⚠ 担当が未確認の補助の変更 ${f.length} 件（${[...new Set(f.map((e) => LABEL[e.by.product]))].join('・')}）  → show ${w.slug}`);
    console.log('');
  }
  console.log('── 続けるとき（.agents/rules/agent-handoff.md）──');
  console.log('  1 作業 1 チャット（Codex）／1 作業 1 セッション（Claude Code）。「続けられる」ものごとに新しいチャットを開き、次の 1 行を最初に送る:');
  for (const w of ready) {
    console.log(`    IntMap の作業 ${w.slug} を続けて。最初に node scripts/work-state.mjs resume ${w.slug} を実行し、その出力どおりに進める。`);
  }
  console.log('  このチャットは調整役として残る: 振り分け・各作業の commit の確認（show <slug>）・統合と PR だけを行い、自分では個々の作業を進めない。');
}

/* ── show / resume ─────────────────────────────────────────────────────────────────────────── */
async function show(master, slug) {
  const dir = handoffDir(master);
  const w = readWork(dir, slug);
  const wt = w?.worktree || worktreesOf(master).find((t) => slugFromBranch(t.branch) === slug)?.path || null;
  if (!w) {
    console.log(`作業 ${slug} の状態ファイルは無い。${wt ? `worktree ${wt} は在る——目的と次の一手は記録されていないので、branch の commit と dev-notes から読む。` : 'worktree も無い。'}`);
    return { w: null, wt };
  }
  const m = await measure(wt);
  console.log(`IntMap · 作業 ${slug}（${w.state === 'done' ? '済み' : '進行中'}・${w.role === 'coordinator' ? '調整役' : '担当'}）`);
  console.log(`  目的        ${w.purpose || '未記入'}`);
  console.log(`  担当        ${who(w.owner)}   保持者 ${who(w.holder)}（${ago(w.holder?.since)}から）${w.parent ? `   親 ${w.parent}` : ''}`);
  console.log(`  branch      ${w.branch}`);
  console.log(`  worktree    ${wt || '（無い）'}${m.exists ? '' : '（もう無い）'}`);
  if (m.exists) {
    console.log(`  いまの状態  ${m.head}・未コミット ${m.dirty} 件${m.shortstat ? `（${m.shortstat}）` : ''}${m.dirtyFiles.length ? `: ${m.dirtyFiles.join(' ')}` : ''}`);
    console.log(`  main より先 ${(m.ahead || []).length} commit${(m.ahead || []).length ? '\n' + m.ahead.slice(0, 10).map((l) => '                ' + l).join('\n') : ''}`);
  } else if (w.snapshot) console.log(`  最後に見た  ${w.snapshot.head}・未コミット ${w.snapshot.dirty}・main より先 ${w.snapshot.ahead}（${ago(w.snapshot.at)}）`);
  /* the preview this work was given (worktree.mjs new) — the same server, started the same way from either product */
  try {
    const l = JSON.parse(readFileSync(path.join(wt, '.claude', 'launch.json'), 'utf8')).configurations?.[0];
    if (l) console.log(`  preview     ${l.name}  port ${l.port}  （Claude Code: preview_start ${l.name}／Codex: その worktree で ${[l.runtimeExecutable, ...(l.runtimeArgs || [])].join(' ')}）`);
  } catch { /* no preview entry for this work */ }
  console.log('\n  受けた指示（全文）');
  for (const i of w.instructions) console.log(`  ── ${i.at}・${who(i.by)}\n${i.text.split('\n').map((l) => '    ' + l).join('\n')}`);
  if (!w.instructions.length) console.log('    （記録されていない）');
  const items = (title, arr) => { console.log(`\n  ${title}`); if (!arr.length) console.log('    （無い）'); for (const x of arr) console.log(`    · ${x.text}  — ${who(x.by)}・${x.at.slice(0, 16)}`); };
  items('決まったこと', w.decisions);
  items('済んだこと', w.done);
  console.log(`\n  次の一手\n    ${w.next ? `${w.next.text}  — ${who(w.next.by)}・${w.next.at.slice(0, 16)}` : '（未記入）'}`);
  console.log('\n  待っている処理');
  if (!w.waiting.length) console.log('    （無い）');
  for (const x of w.waiting) console.log(`    · ${x.kind}:${x.ref}  ${x.what || ''}${x.kind === 'pr' || x.kind === 'ci' ? `  → gh pr checks ${String(x.ref).replace(/^#/, '')}` : ''}`);
  const f = foreignChanges(w);
  if (f.length) {
    console.log(`\n  ⚠ 担当（${LABEL[w.owner.product]}）が未確認の補助の変更 ${f.length} 件——取り込む前に中身を確かめ、済んだら ack ${slug}`);
    for (const e of f) console.log(`    · ${e.at.slice(0, 16)} ${who(e.by)} ${e.kind}${e.head ? ` @${e.head}` : ''}: ${e.text}`);
    const ackHead = w.acks?.[w.owner.product]?.head;
    if (ackHead && m.exists) {
      const log = git(wt, ['log', '--format=%h %an %s', `${ackHead}..HEAD`]);
      if (log) console.log(`    確認が要る commit（${ackHead}..HEAD）:\n${log.split('\n').map((l) => '      ' + l).join('\n')}`);
    }
  }
  console.log('\n  直近の経過');
  for (const e of (w.events || []).slice(-8)) console.log(`    ${e.at.slice(0, 16)} ${who(e.by)} ${e.kind}: ${e.text}`);
  return { w, wt };
}

/* ── writes ────────────────────────────────────────────────────────────────────────────────── */
function load(dir, slug, me) { return readWork(dir, slug) || blank(slug, me); }

function event(w, me, kind, text, head) { w.events.push({ at: now(), by: by(me), kind, text, ...(head ? { head } : {}) }); }

export async function save(master, slug, me, opts, { quiet = false } = {}) {
  const dir = handoffDir(master);
  const w = load(dir, slug, me);
  const wt = opts.worktree || w.worktree || worktreesOf(master).find((t) => slugFromBranch(t.branch) === slug)?.path || null;
  if (wt) w.worktree = wt;
  const m = await measure(wt);
  const said = [];
  const stamp = (text) => ({ at: now(), by: by(me), text });
  if (opts.purpose) { w.purpose = opts.purpose; said.push('目的'); }
  if (opts.role) { w.role = opts.role; said.push(`役 ${opts.role}`); }
  if (opts.parent) { w.parent = opts.parent; said.push(`親 ${opts.parent}`); }
  if (opts.instructions) { w.instructions.push(stamp(opts.instructions)); said.push('指示'); }
  const quote = (t) => `「${String(t).length > 60 ? String(t).slice(0, 60) + '…' : t}」`;   /* the event says WHAT, so the owner reading the assistant's trail sees the content */
  for (const d of opts.decision || []) { w.decisions.push(stamp(d)); said.push('決定' + quote(d)); }
  for (const d of opts.done || []) { w.done.push(stamp(d)); said.push('済み' + quote(d)); }
  if (opts.next) { w.next = stamp(opts.next); said.push('次の一手' + quote(opts.next)); }
  for (const x of opts.wait || []) {
    const mm = String(x).match(/^([a-z-]+):(\S+)\s*(.*)$/);
    if (!mm) throw new Error(`--wait は kind:ref 説明 の形（例: --wait "ci:#1640 PR の CI"・"build:hvt 時代タイルの再生成"）: ${x}`);
    w.waiting = w.waiting.filter((y) => y.ref !== mm[2]);
    w.waiting.push({ kind: mm[1], ref: mm[2], what: mm[3], at: now(), by: by(me) });
    said.push(`待ち ${mm[1]}:${mm[2]}`);
  }
  for (const r of opts.unwait || []) { w.waiting = w.waiting.filter((y) => y.ref !== r); said.push(`待ち解除 ${r}`); }
  if (opts.state) { w.state = opts.state; said.push(opts.state === 'done' ? '完了' : opts.state); }
  if (m.exists) w.snapshot = snap(m);
  w.updatedAt = now();
  /* The holder is whoever wrote last with a known product: writing IS working on it. */
  if (me.product !== 'unknown' && (w.holder?.product !== me.product || w.holder?.session !== me.session)) {
    event(w, me, 'hold', `${who(w.holder)} から保持を引き継いだ`, m.head);
    w.holder = { ...by(me), pid: me.pid, since: now() };
  }
  event(w, me, opts.kind || 'save', opts.note || said.join('・') || '状態を更新', m.head);
  writeWork(dir, w);
  if (!quiet) console.log(`✓ ${slug} を記録した（${said.join('・') || '状態のみ'}）→ ${fileOf(dir, slug)}`);
  return w;
}

export async function ack(master, slug, me) {
  const dir = handoffDir(master);
  const w = readWork(dir, slug);
  if (!w) throw new Error(`作業 ${slug} の状態ファイルが無い`);
  const m = await measure(w.worktree);
  const f = foreignChanges(w);
  w.acks = { ...(w.acks || {}), [me.product]: { at: now(), head: m.head || null, session: me.session } };
  event(w, me, 'ack', `補助の変更 ${f.length} 件を確かめた`, m.head);
  w.updatedAt = now();
  writeWork(dir, w);
  console.log(`✓ ${slug}: ${LABEL[me.product] || me.product} が補助の変更 ${f.length} 件を確かめたと記録した`);
}

/* ── CLI ───────────────────────────────────────────────────────────────────────────────────── */
function parse(argv) {
  const flags = { decision: [], done: [], wait: [], unwait: [] };
  const pos = [];
  const multi = new Set(['decision', 'done', 'wait', 'unwait']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const k = a.slice(2);
    if (['all', 'instructions-stdin', 'own', 'brief'].includes(k)) { flags[k] = true; continue; }
    const v = argv[++i];
    if (v === undefined) throw new Error(`${a} に値が無い`);
    if (multi.has(k)) flags[k].push(v); else flags[k] = v;
  }
  return { pos, flags };
}

async function main() {
  const { pos, flags } = parse(process.argv.slice(2));
  const cmd = pos[0] || 'list';
  const master = masterOf();
  if (!master) throw new Error('git のリポジトリの中で実行する');
  const me = whoAmI(process.env, flags);
  const slugArg = () => pos[1] || slugFromBranch(git(process.cwd(), ['rev-parse', '--abbrev-ref', 'HEAD']))
    || (() => { throw new Error('slug を渡すか、feat/<slug> の worktree の中で実行する'); })();
  if (cmd === 'list') return list(master, me, flags.all);
  if (cmd === 'brief') { for (const l of briefLines(master, { me })) console.log(l); return; }
  if (cmd === 'show') { await show(master, slugArg()); return; }
  if (cmd === 'resume') {
    const slug = slugArg();
    const { w, wt } = await show(master, slug);
    await save(master, slug, me, { kind: 'resume', note: `${who(me)} が続きを引き受けた`, worktree: wt }, { quiet: true });
    console.log(`\n✓ 保持者を ${who(me)} にした。${wt ? `作業場所: ${wt}（ここへ移ってから手を進める）` : 'worktree が無い——branch から node scripts/worktree.mjs new で作り直すか、PR を見る'}`);
    console.log('  手を進めたら: node scripts/work-state.mjs save ' + slug + ' --done "…" --next "…"（.agents/rules/agent-handoff.md）');
    if (w && w.owner?.product !== me.product) console.log(`  ⚠ 担当は ${who(w.owner)}。あなたは補助——commit は担当が確かめてから取り込む。merge はしない。`);
    return;
  }
  if (cmd === 'save') {
    const slug = slugArg();
    let instructions = null;
    if (flags['instructions-file']) instructions = readFileSync(flags['instructions-file'], 'utf8').trim();
    if (flags['instructions-stdin']) instructions = readFileSync(0, 'utf8').trim();
    if (me.product === 'unknown') console.error('⚠ 製品が環境から分からない——--as claude|codex を付ける（保持者は変えずに記録する）');
    await save(master, slug, me, {
      purpose: flags.purpose, role: flags.role, parent: flags.parent, instructions,
      decision: flags.decision, done: flags.done, next: flags.next, wait: flags.wait, unwait: flags.unwait, worktree: flags.worktree,
    });
    if (flags.own) {
      const dir = handoffDir(master); const w = readWork(dir, slug);
      w.owner = { ...by(me), since: now() }; event(w, me, 'own', `担当を ${who(me)} にした`); writeWork(dir, w);
    }
    return;
  }
  if (cmd === 'ack') { await ack(master, slugArg(), me); return; }
  if (cmd === 'done') { await save(master, slugArg(), me, { state: 'done', kind: 'done', note: '作業を終えた' }); return; }
  throw new Error(`unknown command: ${cmd}\nusage: node scripts/work-state.mjs [list [--all] | show <slug> | resume <slug> | save [<slug>] … | ack <slug> | done <slug> | brief]`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(`✖ ${e.message}`); process.exit(1); });
}
