---
title: Claude Code と Codex のあいだで作業を一言で引き継ぐ——作業ごとの状態ファイル・入口・戻りの表示、AppData の製品ごとの振り替えの解消
date: 2026-12-03
internal: エージェントの作業環境の変更で、読者に見える挙動は変わらない
---

〈依頼〉 Claude Code が使用上限に当たったとき、Codex に「Claude Code の続きをやって」と言うだけで同じ状態から続けられ、戻ったときは言われなくても補助の変更が届く仕組み。

## 0. 何が起きていたか（2026-12-03）
- 調整役の Claude Code が子セッション約 20 本を動かしている最中に上限に当たった。Codex は会話履歴 16 件を読み直して状態を掘り起こし、8 件を二重に起動した。成果は各 worktree のローカル commit と Codex 側のフォルダのメモ（`Documents\Codex\…\claude-handoff\*.md`）に、申し送りは親の共有ノートに置かれ、Claude Code はどちらも読まなかった。
- 原因は 1 つ: **作業の状態が製品の会話の中にしか無かった。**

## 1. 作ったもの
- `scripts/work-state.mjs`: 作業 1 本（slug）に状態ファイル 1 本。置き場は蓄積メモリの隣（`~/.claude/projects/<鍵>/work-state/work/<slug>.json`）＝OneDrive の外・worktree の外・両製品が読み書きできる場所。目的・指示の全文・決定・済み・次の一手・待ち・親子・担当と保持者（製品とセッション ID）・経過を持つ。branch・HEAD・差分・main より先の commit は読むたびに worktree から測り、最後に見た分だけを `snapshot` に残す（worktree が消えても何かを言える）。
  - `node scripts/work-state.mjs`: 進行中の全作業。状態ファイルの無い worktree も git から出す。保持者・動作（待ち行列の切符とその worktree を名指すプロセス）・判定（「⛔ 二重に起動しない」）・次の一手と、続けられるものごとに新しいチャットへ送る 1 行。
  - `resume <slug>`（全部を出して保持者になる）・`save`・`ack`（補助の変更を確かめた）・`done`・`show`。
- 配線: `worktree.mjs status --brief`（両製品の SessionStart hook がすでに走らせているコマンド）が「⚠ 補助が触り、担当が未確認の作業」と「この作業の保持者は別の製品」を出す。**hook のコマンドは増やしていない**ので `.codex/hooks.json` の hash は変わらず、Codex の `/hooks` の承認をやり直す必要が無い。`worktree.mjs new` が状態ファイルを作り、`done` が「済み」にする。
- 規則: `.agents/rules/agent-handoff.md`（状態は手を進めるたびに書く・1 作業 1 チャット・調整役の残り方・補助の変更は担当が差分を読んでゲートを自分で通してから取り込み `ack`・どちら向きでも同じ）。`AGENTS.md` §0 の 6、`CLAUDE.md` の import、`.codex/config.toml` C-8、skill §1・§4b、`docs/AGENT-SETUP.md` §13。

## 2. 測って見つかった差: `%LOCALAPPDATA%` は製品ごとに別物だった
- Claude Code（`Packages\Claude_pzs8sxrjxfjjc`）と Codex（`Packages\OpenAI.Codex_2p2nqsd0c76g0`）はどちらも MSIX のアプリで、AppData への書き込みはパッケージの中へ振り替えられる。中からは実体と重ねて見えるので差が見えない。**WMI で両パッケージの外のプロセスから列挙**して分かった: 実体の `intmap-locks\heavy` に切符 0 枚、Claude Code の写しに 9 枚。`git worktree list` でも Claude Code が作った 7 本は `Packages\Claude_…\LocalCache\Local\intmap-worktrees` にあり、実体の `intmap-worktrees` には別の 1 本だけ。
- ⇒ 「マシンに 1 つ」の重い処理の待ち行列は製品ごとに 1 つで、worktree の置き場も製品ごとに違っていた。ユーザーフォルダ直下は振り替えられないので、共有するものの根を `~/.intmap`（`scripts/lib/shared-root.mjs`）にし、`worktree-base.mjs` と `heavy-lock.mjs` の `LOCK_DIR` をそこから導出した。旧い置き場は `worktreeRoots()` に残り（既存の worktree は動かさない）、一覧は旧い待ち行列の切符も読む。`codex-setup.mjs` の書き込み許可にも入れた。
- データの置き場（`intmap-data`）も製品ごとに別の実体だが、内容のハッシュで決まる写しなので結果は同じ（ディスクと初回の取得時間だけ）。共有が要るものではないので動かしていない（`docs/AGENT-SETUP.md` §5 に記した）。

## 3. ついでに見つかった根本原因: プロセス一覧が日本語のコマンド行で壊れていた
- `scripts/lib/worktree-processes.mjs` の `listProcesses()`（`worktree.mjs done` の後片付けも使う）が、並行セッションが `git commit -m "<日本語>"` を走らせている間、毎回 `Unexpected token … is not valid JSON` で失敗していた。Windows PowerShell 5.1 は標準出力を CP932 で書くので、「表」（95 5C）のように 2 バイト目が 0x5C のものがバックスラッシュとして JSON の文字列を壊す。`[Console]::OutputEncoding = UTF8` を先に置いて直した（実測: 605 プロセスを 1.3 秒で読めるようになった）。
- 一覧の速さ: 最初の実装は 98 秒（`tasklist` 11.6 秒・worktree 32 本の git を直列に約 0.5 秒ずつ）。生存確認を `process.kill(pid, 0)` に替え、git を並列にして 6.6 秒。

## 4. 通しで確かめたこと（この作業自身で）
1. Claude Code として、この作業（`agent-handoff`）を `save` で書き出した（目的・指示の全文・決定 3・済み 3・次の一手・親 `local_70f24594-…`）。
2. Claude Code の環境変数を全部外し `CODEX_THREAD_ID` だけを持つシェル（Codex 側）で、原本から `node scripts/work-state.mjs` → 32 本の一覧に `agent-handoff` の担当・保持者・判定「続けられる」・次の一手と、送る 1 行が出た。実行中の 14 本は「⛔ 二重に起動しない」。
3. 同じシェルで `resume agent-handoff` → 指示の全文・preview（`intmap-preview-agent-handoff` port 4600・Codex で打つ `node scripts/serve.mjs …`）・「あなたは補助」が出て、保持者が Codex になった。`save --done … --next …`。
4. Claude Code として `node scripts/worktree.mjs status --brief`（hook と同じコマンド）→ 「⚠ 補助が触り、担当が未確認の作業: agent-handoff（Codex・3 件）」と「保持者は Codex … 次の一手: …」が出た。`show` で経過を読み、`ack`・`resume` の後は 2 行とも消えた。
- Codex の実物のアプリでは走らせていない（Codex 側はシェルの環境で再現した）。このマシンの Codex は `[hooks.state]` が空で SessionStart hook が一度も信頼されていない——そのため Codex 側の入口は hook に頼らず、`AGENTS.md` §0 の 6（Codex が必ず読む）から `work-state.mjs` を打たせる形にした。
- 検査: `tests/agent-handoff-checks.test.mjs`（両製品のシェルで実物のスクリプトを走らせる通し 1 本・worktree が消えた後・置き場）、`tests/worktree-safe-home-checks.test.mjs` を共有の根に合わせた。

## 5. 触らなかったもの
- `~/.codex/config.toml`: 利用者の設定は `approval_policy = "never"`・`sandbox_mode = "danger-full-access"` で、`codex-setup.mjs --apply` は `workspace-write` へ狭めてしまうので走らせていない。
- 進行中の他の作業の状態ファイルは書いていない（各担当が書く。書かれていない worktree も一覧には出る）。
