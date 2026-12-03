---
title: Atlas の表示文と根拠を照合し、再読込後に回答と操作を戻す
date: 2026-12-03
newsen: Atlas checks cited evidence against the text shown in each part of a research answer. Reloading keeps code, equations and dashboard controls available.
newsjp: Atlas の調査回答では、表示する文ごとに出典との対応を確認します。再読み込み後もコード、数式、ダッシュボードの操作を利用できます。
---

3% を記録した観測を引用する回答で、冒頭と本文を 30% に変えると、旧実装は両方に同じ出典ピルを付け、根拠一致率は 1 だった。旧地図復元は、ベースマップ、投影、レイヤーが変わらない条件でも成功を返した。

冒頭と各ブロックの表示文を個別に監査し、監査時の文面が変わった場合に対応する根拠ピルを再利用しない。観測・予測、定義、範囲、版と位置の情報を事実に保持し、保存件数とモデル向けの提示件数を分離した。同じ観測の矛盾と順位比較で用いる測定条件をそろえ、単位を換算する。回答の本文・留保の原文を保持する。

子からの採用側では、成功した呼び出しの版とセルを特定した後に `compareObservedFact(assertion, receipt)` を使える。説明文は別に `compareCapabilityClaim(text, receipt, dimensions)` で評価する。説明文が機械照合できない場合も、確認できた事実を親へ渡せる。

回答の再読み込みでは、構造化回答とダッシュボードの宣言を原本の描画器へ渡す。操作の選択とワークスペースのデータ版を保存し、読者の操作時に参照する。回答の地図復元は、設定操作の後に状態を読み返す。
