---
title: Atlas の図を、出典欄が空というだけで拒否しない（出典の記載なし、と正直に書いて描く）
date: 2026-12-02
newsen: Atlas now draws a chart even when no source was named, and the caption says the source was not stated.
newsjp: Atlas は出典が示されなくても図を描くようになり、キャプションに「出典の記載なし」と表示します。
---

〈依頼〉図の描画が `spec.source` の空だけで拒否されていた。数値は手元にあるのに利用者は図を受け取れなかった。

- 拒否は 3 層にあった: `js/atlas-chart.js` の `no_source`、能力の schema `required: ['kind','source']`（ループが呼び出し前に弾く）、プロンプト・ツール説明の「REQUIRED／refused without it」。
- 直し: 描画側の拒否を撤去、schema の必須から `source` を外し、説明を「必ず添える・無くても描く・捏造しない」に。キャプションは空なら「出典の記載なし」（5 言語）。数値が壊れている場合（非数値・点の不足）は従来どおり拒否。
- 検査: 空・空白・未指定の 3 通りで描画され「記載なし」になること、出典ありは原文のまま出ること、壊れた数値は拒否されること。ループの schema 検査は必須の `kind` 欠落に付け替え。
- 同じ形は `js/board-spec.js:137`（board の `source-required`）にもある。今回の範囲外なので触れていない。
