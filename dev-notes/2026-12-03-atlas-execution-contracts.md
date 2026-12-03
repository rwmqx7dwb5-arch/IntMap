---
title: Atlas の要件、元結果、部分成果を持ち越し、停止と完了をDBで確定
date: 2026-12-03
newsen: Atlas keeps distinct requirements and revised results straight, can reread complete saved tool material, and keeps completed work when a job stops.
newsjp: Atlas は別々の要件と成果物の改訂を区別し、保存した道具の結果を読み直せます。ジョブを停止しても完了済みの成果を保持します。
---

## 再現と変更

- 通常のターン入口で MW と mW が同じ要件になり、MW だけを確認しても完了になった。検証は計画にある要件のIDを使い、計画のない要件も初回登録時に採番して次の判定へ渡す。成果物は同じIDに対する明示改訂で入れ替える。
- 結果索引を新しい観測の後に読めるようにし、パスで選んだ値にも同じページ分割を適用した。圧縮後の検索項目はプロバイダーが返した検索ID、出典、引用の付いた応答範囲を元の参照から読める。プロバイダーが返さなかったページ本文と取得時点の版は補わない。
- 子は付与された能力の完全なスキーマを範囲指定で読める。成功した実行の版付きセルと構造化した事実を照合し、言い換えた文章自体の判定とは分ける。完備が観測された空配列を実行条件つきの結果として採用する。
- 保存済みの子タスクには再表示、未達の続行、最初から実行する指定を追加した。モデル応答を受領した時点で使用量を計上する。永続ジョブの最終確定時に依頼版、リース、停止要求をDBで照合し、完成済みの成果を保持する。

## 検査

`node --test tests/atlas-execution-contracts-checks.test.mjs` は通常のターン、子の実行、ジョブ実行器を通す。
`supabase/tests/60_atlas_job_final_commit_test.sql` はDBで停止、失効、依頼の競合を検証する。