---
title: 重い処理をマシン全体の待ち行列に並べる（並行セッションで PC が固まる問題）
date: 2026-12-03
---

2026-12-02、約 19 の並行セッションが歴史の生成器を同時に回し、PC が固まった。直後の実測: 空き物理メモリ 0.0 GB、コミット 109〜112 / 127.5 GB、`build-hist-clio.mjs` 23.2 GB、`build-hist-admin-recon.mjs --report` 9.9 GB と 5.3 GB。2026-12-03 の再開時にも `static-checks.mjs`（`check:static`）が 1 本 4.1〜4.5 GB で同時に 4 本走り、空きは 0.7〜0.9 GB だった。調整の仕組みは無く、暫定の `mkdir %LOCALAPPDATA%\intmap-locks\heavy-build` は知らされたセッションだけが `until mkdir …; do sleep 60; done` で待つ形で、全部を 1 本ずつに並べ、持ち主が死ぬと残った。

- `scripts/heavy-lock.mjs` を足した。重い入口は import の直後に `await heavyEntry(import.meta.url)` を持ち、自分が入口のときだけ `%LOCALAPPDATA%\intmap-locks\heavy\` の FIFO に並ぶ。「今の空き − 実行中の各プロセスがまだ伸びうる分 − 先に並ぶ者の必要量」に収まれば始まり、実行中が無ければ必ず始まる。必要量はこのマシンで同じコマンド（スクリプト名＋フラグ）が直近 5 回に使ったピークの最大で、初回だけ V8 のヒープ上限を使う。固定の同時実行数は書いていない。死んだ PID の切符は捨てる。CI では何もしない。子プロセスは親の枠を継ぐ。
- 学習するピークは Windows では private bytes のピーク（`PeakPagefileUsage`）。working set のピーク（`maxRSS`）は負荷下で刈り込まれ、実測で 16 スレッドの clio が working set 1.7 GB・private 30.1 GB だった。
- 組み込んだ入口: `scripts/build-hist-*.mjs` 全 14 本、`--max-old-space-size` を宣言した `build-coastline.mjs`・`rail/build.mjs`・`build-subcables.mjs`、`static-checks.mjs`、`vite build`（`vite.config.js`。dev サーバは並ばない）。どれが並ぶべきかは `tests/heavy-build-guard-checks.test.mjs` が `build-hist-*` と `package.json` の宣言から数える。
- 背景の待ちの正体（2026-12-03 の bash 45 本の分類）: 多くは暫定ロックの `until mkdir …; sleep 60` と各セッションの検査の実行で、親が見えないのは Git Bash の起動形のため（孤児とは限らない）。手順（`.agents/skills/intmap-round/` §2）に「自前のロックや待ちループを書かない」「PR 1 本に `--watch` 1 本」を書いた。
- 生成器自体のメモリ削減（clio・recon）は別の PR で、出力のバイト同一を示して行う。
