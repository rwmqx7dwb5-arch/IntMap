---
title: 重い処理の待ち行列が、消えかけの mutex で落ちないようにする
date: 2026-12-03
---

`scripts/heavy-lock.mjs` の短い mutex（`%LOCALAPPDATA%\intmap-locks\heavy\mutex` を mkdir で取る）について。

- **観測（2026-12-03）**: 南北アメリカと南アジアの担当で、歴史の全体ビルドが待ち行列に入る際に、mutex の mkdir が `EPERM: operation not permitted` を返して終了した。
- **原因**: 従来の待ち行列は `EEXIST` だけを競合として扱っていた。Windows で別プロセスがディレクトリを削除している間は、最後のハンドルが閉じるまで削除が保留され、mkdir が `EPERM` を返すことがある。削除中に返りうる `EACCES` と `EBUSY` も同じ扱いにする。
- **修正**: mkdir が競合を示したら、既存の待ち時間の範囲内で次の確認まで待つ。owner の作成には排他指定を付け、取得をやり直す間に後続の所有者が書いた記録を上書きしない。中断された owner の書き込みで空ファイルが残った場合は既存の失効判定で回収する。`ENOSPC` などは例外として呼び出し元へ返す。
- **検査**: `tests/heavy-build-guard-checks.test.mjs` で mkdir と owner 作成にエラーを注入し、競合とファイルシステム障害の扱いを区別する。空の owner はテスト専用の待ち行列で実プロセスが回収できることを確認する。
