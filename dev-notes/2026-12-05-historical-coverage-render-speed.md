---
title: 当時の行政区分の被覆計算で単一面の再結合を省く
date: 2026-12-05
newsen: Historical coverage reuses single polygons already normalized by the land intersection.
newsjp: 陸地との交差で確定した単一の面は、同じ形を結合し直さずに行政区分の被覆計算へ進みます。
---

- 陸域との交差が単一の面を返した場合は、その面から既知範囲を差し引く。複数面の和集合と、精密演算への切り替えは従来の処理を使う。
- 1871年2月24日と1924年6月15日の世界入力で、被覆集計・斜線の面・ラベルの結果を丸ごと比較した。いずれも従来との出力のSHA-256が一致した。
