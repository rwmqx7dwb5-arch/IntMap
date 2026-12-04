---
title: Atlas の資料と未完事項を再開まで保持する
date: 2026-12-04
newsen: Atlas keeps prior research when you change a running request or return to a longer job. It also keeps the deletion request if your account is temporarily offline.
newsjp: Atlas は実行中に条件を追加したときや長い作業を再開するとき、取得済み資料を引き継ぎます。通信が途切れたときも、アカウントからの削除要求を保持します。
perf-growth: async.chunks.atlas-knowledge
---

原文保存を遅らせると直後に本文を読めず、75件の未完要求を追加しても次の読込へ届かなかった。保存の確定を待って本文を解放し、未完事項の表示予算を保持件数から切り離した。

親とブラウザーの子は同じ能力探索の観測を読み、永続ジョブにも実行先の候補・許可・回復方法を渡す。永続ジョブの子は追加指示の前に読んだ原文と出典を引き継ぐ。画像付き委譲は画像全体を照合してから応答を再利用する。

短い引用の位置を原資料の版とともに保持し、表示文の測定値・対象・指標・時期を照合する。アカウント上の知識の削除要求は端末に保持し、同期時に再試行する。

CI では統合知識の遅延読込チャンクが 87.3 kB から 91.3 kB に増えた。単件・全件の削除記録を端末で永続化し、同期・再接続・再ログイン時に反映して、古いアカウント上のコピーの復活を防ぐ処理を含む。
