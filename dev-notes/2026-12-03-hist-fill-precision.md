---
title: 地方区分の穴埋め（Natural Earth を 0.01° に間引いた線）に、ズーム 8 以上で元の輪郭を出す詳細線を付けた
date: 2026-12-03
pr: 1617
newsen: Zoomed in, the historical first-level divisions that are drawn from today's Natural Earth outlines now follow Natural Earth's own lines instead of a 1 km simplification.
newsjp: ズームインしたとき、今日の Natural Earth の輪郭から描く過去の第1級区分（穴埋め）が、約 1 km 間引いた線ではなく Natural Earth の元の線をたどるようになりました。
---

〈依頼〉描かれている歴史の線のうち、生成時に精度を落としたものを典拠の精度へ戻す（`check:histlineprecision` の作業一覧の上位）。

## 0. 測った

`data/hist-admin-fill.js`（1,229 行・1,096 単位）は `data/admin1-world.json.gz`（Natural Earth 10m admin-1 を Douglas–Peucker 0.01°・4 桁に
間引いた写し）の輪郭をそのまま使い、詳細線が無かったので、どのズームでも約 1 km 間引いた線が出ていた。
Natural Earth の元の頂点（2026-12-03 に master から取得・40.7 MB）は、出荷中の線から **中央値 0.17 km・p90 0.65 km・p99 1.0 km**
離れていた（25 km 以内の頂点。全体表示が落とす小島 983 頂点を除く）。

## 1. 直した

- `scripts/build-border-detail.mjs`: 今日の輪郭を述べる記録（`HIST_ADMIN_GAPS` の `todayOutline`）も詳細線の対象にした。行の ISO 3166-2
  （列 10）で Natural Earth の単位を引き、`scripts/build-admin1.mjs` の `simplifyGeom`（同じ許容値）で間引いた形が出荷中の行と**バイト単位で一致**
  したものだけを採る——**1,229 行すべて一致**。詳細線は間引きなし（23.2 万頂点・5.2 MB・276 断片・`index-hist-admin-fill.json`）。
- `scripts/build-admin1.mjs`: `simplifyGeom` を export し、ビルドは直接実行のときだけ走る。`--fetch-raw` が元の輪郭を手元に置く（詳細線の生成器はダウンロードしない）。
- `data/border-detail` を作り直して公開（`data-assets.json`）。

## 2. 配布サイズ

詳細線の断片 5.2 MB（276 本・`data/border-detail`、git の外）を足したので、配布の `dist.total` と `dist.data` の天井を
PR の CI が測った値（1,635,660.8 kB／1,276,010.3 kB）まで上げた（`tests/perf-baseline.json`）。読まれるのはズーム 8 以上で
穴埋めの行が画面にあるときだけで、起動時の読み込み（eager）は変わらない。

## 3. 検査

- `tests/history-boundary-precision-checks.test.mjs`: 詳細線の対象の発見に `todayOutline` を含める。
- `npm run check:borderdetail`（公開後・緑）。`check:histlineprecision` の台帳: 穴埋めの generation **528,556 km → 0 km**（作業一覧から消えた）。
