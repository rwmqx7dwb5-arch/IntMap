---
title: Atlas の GIS が取得条件と入力版を保ち、地図と経路を正しく扱う
date: 2026-12-04
newsen: Saved GIS analyses retain filters and input versions. Atlas preserves temperature changes, precise OSM coordinates and distinct route constraints, and can preview Overture from partial reads.
newsjp: 保存した地理分析が絞り込み条件と入力版を保持します。Atlas は温度差、OSM の座標と地物 ID、経路の回避区域を保持し、Overture の先頭を部分読み取りできます。
perf-growth: dist.assets, async.chunks.gis-overture
---

添付3件の GIS・経路を確認した。反経線を横切る範囲は保存時に落ち、削除して再取得した入力の下流は古い結果を再利用した。取得要求を保存し、解決済み入力の版で再利用を判断する。停止信号をパイプラインおよび遅延した帯の描画まで伝える。

緯度 0〜80 度の Web Mercator の試験で、南端の要求は縦約 11,132 m だった。14,000 m の overview は選択されず、7,000 m の格子を使う。STAC 項目の単位、欠損値、倍率と解像度を継承した。Celsius と Kelvin の等しい温度差の比較は 0 に戻った。

Overpass は地物 ID と精度を保ち、共通のホスト待ち行列と実行中の応答を共有する。Overture は Worker で列を復号し、必要な列と行を段階的に読んで、プレビューには未走査範囲を明示する。経路の結果には回避区域の形を含める。

配布ファイルは CI 実測で 25,788.9 kB から 26,000.7 kB に増えた。追加の大部分は Overture 専用 Worker と復号器で、要求時に別スレッドへ読み込む。Worker を使えない環境で使う既存の読取経路も維持する。Chromium の配布ビルドに合成 Parquet を渡し、先頭1件と全件3件を確認した。同じ版への問い合わせ2回で、ファイル長を確認する通信は1回だった。

後続の CI では、Overture を要求したときに読み込む `gis-overture` が 18.1 kB から 20.2 kB に増えた。プレビューの総数が未確認であることと、保存後に再利用した場合にも元の取得範囲を判別できるよう、走査状態をデータセットと Atlas の結果に保持する。

永続ジョブでは空間結合と区域別ベクトル集計の左入力を保存済み部分から再開し、横断する相手と出力順序を通し実行と照合した。
