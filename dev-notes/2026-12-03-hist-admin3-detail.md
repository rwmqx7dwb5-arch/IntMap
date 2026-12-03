---
title: OHM の第 3 級の地方区分（hist-admin3）にも、ズーム 8 以上で元の精度の詳細線を付けた
date: 2026-12-03
newsen: Zoomed in, the third-level historical subdivisions from OpenHistoricalMap now follow their recorded lines instead of a 400 m simplification.
newsjp: ズームインしたとき、OpenHistoricalMap の第 3 級の歴史的な地方区分が、約 400 m 間引いた線ではなく記録どおりの線をたどるようになりました。
---

`check:histlineprecision` の作業一覧で、穴埋めの次に大きかった generation の欠陥が `data/hist-admin3.js`（OHM の admin_level 7・
2,067 行）の 113,173 km だった。第 1・2 級と国境には `data/border-detail` の詳細線（0.0005°・5 桁）があったが、第 3 級だけ
全体表示の 0.004°・4 桁のまま。この束は OHM のタイルが届かないときに地図が線を描く経路で使われる。

- `scripts/build-border-detail.mjs` の OHM の束の一覧に `hist-admin3`（キャッシュ `ohm-adm7-cache`）を足した。仕組みは第 1・2 級と同じで、
  元の関係を出荷時の切り方で切り直して出荷中の行と一致したものだけを詳細線にする。
- 元の関係 2,067 件を OpenHistoricalMap の Overpass から取得（2026-12-03）。**2,022 行が一致して詳細線**（13.2 万頂点・2.8 MB・43 断片）、
  45 行は取得した元データから出荷形状を再現できず、既存の概観線を維持した（台帳に 2,976 km 残る）。
- 前後: 詳細線の頂点は出荷中の線から **中央値 0.066 km・p90 0.24 km・p99 0.39 km**（全体表示が落とす小島の分は最大 7.0 km）。
  台帳の第 3 級の generation **113,173 km → 2,976 km**。
- 境界精度の回帰検査 24 件、`check:borderdetail`、`check:histlineprecision` が通過。詳細索引は 131,757 頂点、2,783,898 バイト、最大断片 267,624 バイトを記録。
