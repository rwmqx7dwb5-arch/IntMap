---
title: GeoTIFF の有効画素と COG の総量を保ち、ラスターを窓で読み直す
date: 2026-12-05
pr: 1693
newsen: GeoTIFF internal masks now exclude invalid pixels from analysis. COG totals use original samples, and zooming into a large drawn raster shows its source detail.
newsjp: GeoTIFF の内部マスクを解析に適用し、COG の総量は元画素から計算します。大きなラスターは地図を拡大すると元の詳細を表示します。
---

## 再現と修正

GDAL 3.12.2 が作った内部マスク・NoData・平均縮小画像つき TIFF で、無効画素 9999 が有限値になり、縮小画像の総量計算が元画像を参照しないことを再現。マスクを本体と同じ範囲読取で適用し、正しい有効画素 14 個と総量 71 を照合した。分類・画素総量・品質判定は元画像を使用する。書き出しと再取得で quantity・垂直基準・出典を運ぶ。

## 窓の処理

ローカル TIFF を Blob の範囲から開く。北向きの経緯度格子は登録時に展開せず、COG と warp は必要範囲を復号し、窓キャッシュは完成計画が保持される限り欠けた断片を再計算する。分割復旧データは画素窓と概要画像を帯の全展開なしに読み取れる。大きい格子は拡大時に地図範囲の詳細を表示し、定数の有効帯は1色で描画する。

旧来の定数ラスター拒否文を廃止したため、繁体字・簡体字の inline 床を各 1 件更新した。翻訳表の既存行は保持する。
