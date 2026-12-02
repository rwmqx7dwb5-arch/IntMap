---
title: 作業場の置き場を Temp の外へ移す（2026-12-02 に約 135 の作業場が消えた）
date: 2026-12-02
internal: 開発環境の置き場の変更で、読者に見える挙動は変わらない
---

〈依頼〉 `%LOCALAPPDATA%\Temp\intmap-worktrees` の約 135 の作業場が、追跡ファイルも `.git` も含めて消えた原因の調査と再発防止。

## 0. 測った
- 消えた順序: フォルダの更新時刻は **アルファベット順**（deep-… → delegate-… → … → hist-… → layer-… → map-… → … → world-graph-ports）に約 20 秒おきで、18:0x 頃から 19:56 まで連続。**1 つのプロセスが全 `wt-*` を順に処理した形**。セッションが cwd にしていたり開いていたフォルダだけ残った。
- 残り方: チェックアウトは消え、`.git/worktrees/` の管理ディレクトリは残って prunable になった。`worktree.mjs` の `done` 周辺の注記（git worktree remove が部分的にだけ成功する）と同じ形。
- Temp の他の項目（8 月分の古いフォルダ）は残っていた＝Temp 全体の掃除ではない。

## 1. 否定した候補
- ストレージセンサー: `Microsoft-Windows-StorageSettings/Diagnostic` に 18:30〜20:00 の記録が 0 件（最後は 13:15）。タスクの最終実行 14:40。
- Defender: 同時間帯に検知なし（1150/1151 の定期報告のみ）。
- System/Application ログ: 19:27 に HWiNFO のドライバが Temp に入った以外、掃除に当たるものなし。
- リポジトリのコード: 他人の作業場を消す処理は無い（`done` は自分の分、`sweepAdminRemnants` は管理ディレクトリの残骸のみ）。
- アプリの片付け機能: 自動アーカイブは無効。`clean_up_worktrees` は 30 日以上無活動の、アプリが作った worktree だけ。

## 2. 未確定
- 実行したプロセスは**特定できていない**。タスクスケジューラのログは無効、Prefetch は読めず、他セッションの記録の検索も一部タイムアウトした。
- 利用者の見立て（使用量の上限で多数のセッションが止まった・解除 20:50）: 上限で止まる側に、他人の作業場を消す処理は見つかっていない。ただし否定もできていない。**消えた時刻（〜19:56）と上限に当たった時刻の突き合わせは、記録の最終時刻が再接続で上書きされており成立しなかった。**

## 3. 直したこと
- 既定の置き場を `%LOCALAPPDATA%\intmap-worktrees`（`scripts/lib/worktree-base.mjs`・1 か所の導出）へ。`worktree.mjs` と `codex-setup.mjs` が同じ導出を読む。既存の作業場は動かさず、Codex の書き込み許可には新旧の両方を入れた。
- 作法: `.agents/skills/intmap-round/SKILL.md` §4b（区切りごとの commit と push）。
- 検査: `tests/worktree-safe-home-checks.test.mjs`、既存の 2 本を新しい置き場に合わせた。
