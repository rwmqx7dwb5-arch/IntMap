---
title: Atlas の推論判定とデータ操作に Liquid d1.3-ultra を接続
date: 2026-12-04
newsen: Atlas can classify rows by meaning, select from known candidates, and locate verbatim passages in held data. Classification results can be filtered, aggregated, and mapped.
newsjp: Atlasが行を意味で分類し、候補を選別し、手元のデータから原文を抽出できます。分類結果は絞り込み・集計・地図表示に使えます。
---

推論強度と会話の継続判定を、AIプロキシのタスク単位で Liquid Decision API に接続した。手動指定と短い依頼の省略経路を維持し、Liquid への送信を通常回答のプロバイダー設定から分離した。

`data.classify` は既存データセットの列を読み、分類・モデルの確率・状態を持つ派生データセットを作る。`data.decide` は入力済みの候補から選別し、保持しているテキスト列から原文の範囲を取り出す。範囲の文字列は登録済みの原文と照合する。

公開前の比較基準として、本番の GPT-6.2 Sol に独立にラベルを付けた日英・ローマ字の8件を送った。強度3/4件、継続4/4件が期待ラベルと一致した。入出力トークン・費用・待ち時間はプロキシの応答で測った。
Supabase に登録済みの鍵で Liquid のモデル一覧と実際の判断に接続し、両方とも HTTP 200 と `d1.3-ultra` を確認した。サーバーの選択肢判定と、分類能力のGISレジストリへの登録は回帰試験でも検査する。
分類と抽出がデータセットレジストリを参照するため、既存のレジストリと遅延読込の参照を1か所追加した。分類・選別・抽出の処理は、使うときに読み込む。

