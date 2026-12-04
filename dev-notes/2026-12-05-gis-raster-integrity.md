---
title: GeoTIFF の有効画素と COG の総量を保ち、ラスターを窓で読み直す
date: 2026-12-05
pr: 1693
perf-growth: async.chunks.gis-core, async.chunks.gis-cog, async.chunks.gis-geotiff, async.chunks.gis-recovery
newsen: GeoTIFF internal masks now exclude invalid pixels from analysis. COG totals use original samples, and zooming into a large drawn raster shows its source detail.
newsjp: GeoTIFF の内部マスクを解析に適用し、COG の総量は元画素から計算します。大きなラスターは地図を拡大すると元の詳細を表示します。
---

## 再現と修正

GDAL 3.12.2 が作った内部マスク・NoData・平均縮小画像つき TIFF で、無効画素 9999 が有限値になり、縮小画像の総量計算が元画像を参照しないことを再現。マスクを本体と同じ範囲読取で適用し、正しい有効画素 14 個と総量 71 を照合した。分類・画素総量・品質判定は元画像を使用する。書き出しと再取得で quantity・垂直基準・出典を運ぶ。

## 窓の処理

ローカル TIFF を Blob の範囲から開く。北向きの経緯度格子は登録時に展開せず、COG と warp は必要範囲を復号し、窓キャッシュは完成計画が保持される限り欠けた断片を再計算する。分割復旧データは画素窓と概要画像を帯の全展開なしに読み取れる。大きい格子は拡大時に地図範囲の詳細を表示し、定数の有効帯は1色で描画する。

旧来の定数ラスター拒否文を廃止したため、繁体字・簡体字の inline 床を各 1 件更新した。翻訳表の既存行は保持する。


## 衛星の品質と垂直基準

STAC のバンド宣言から品質コードの意味を運び、COG の生の QA 帯に対して宣言された複数ビット範囲を個別に適用できるようにした。
試験ではゼロに符号化された有効画素だけを残し、雲・飽和・欠陥の条件ごとに配布側の意味を返した。
シーン全体の申告は観測情報として保持し、画素方針がなく品質を評価できない場合は理由を返す。

異なる既知の垂直基準をもつ m の格子が差分とモザイクで成功していた。両演算の共通契約で拒否し、同じ垂直基準を共有する
モザイクは基準を保持する。GeoTIFF の宣言は帯、取得記録、保存・再取得に運び、垂直変換を行っていないことと未確認の基準を示す。

## バンドルの実測

GitHub Actions の Vite 出力で、基準 5ae7f0c12 から 95646bca5 への増加は `gis-core` が
716.60 → 724.90 kB、`gis-cog` が 10.15 → 12.61 kB、`gis-geotiff` が 29.72 → 32.64 kB。
同じ2ビルドの GitHub artifact にある計測ファイルを `check:perf` の生バイト指標にそろえると、
`gis-core` が 716,022 → 724,329 bytes、`gis-cog` が 9,857 → 12,321 bytes、
`gis-geotiff` が 29,734 → 32,659 bytes。起動時と遅延読込の集計 raw/gzip は許容帯内だった。
GIS を開いた後に読む経路に、投影と算術の窓処理、取得時の有効性・品質評価、TIFF の内部マスクと
数量・垂直基準・由来の読取をそれぞれ追加した。
[基準ビルド](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47390566633/job/145278498278)
[変更後ビルド](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47419761446/job/145346333907)

衛星の品質・垂直基準を追加した候補 37a40ea5f の同じ指標では、`gis-core` が 716,022 → 724,541 bytes、
`gis-cog` が 9,857 → 13,841 bytes、`gis-geotiff` が 29,734 → 32,659 bytes、
`gis-recovery` が 5,796 → 9,004 bytes。復元側の増加は、ラスター断片の SHA-256、全帯を開かない窓読取、
表示用概要、通常のプロジェクト保存でも共有できる格子断片の読み戻しを担う。
起動と遅延読込の raw/gzip 集計はいずれも許容帯内だった。
[37a40ea5f の計測元](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47428789745/job/145387986536)
