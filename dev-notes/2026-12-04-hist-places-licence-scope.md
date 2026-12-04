---
title: Pleiades の継承条項つき・点で置ける地点を取り込み、地点の使われた期間で描く
date: 2026-12-04
newsen: More ancient Pleiades places now appear on historical maps, each shown only in the years the site was in use.
newsjp: Pleiades の古代地点が増え、各地点はその遺跡が使われていた年代の地図にだけ表示されるようになりました。
---

〈依頼〉share-alike で除外していた地点と、settlement 以外の種別を、ライセンス方針（NC・ND の明記だけ止める）に照らして取り込む。

## 0. 測った（Pleiades 全データ 42,440 地点・2026-12-03 取得）
- 権利: CC BY 3.0 が 42,439、CC BY-SA 3.0（AWMC）が 1。NC・ND は 0。
- 取り込み条件: settlement 8,315 件 + Point の位置を持つ他の地点 4,795 件。川・道（線）、地域・民族（面か位置なし）の 5,975 件は点で名指せないので外す。
- 地点の位置の期間（locations の start/end）は 41,196 件が持つ。終端が 2000 以降（今も使われている）は 3,840 地点。

## 1. 直したもの
- `licenceOf`: NC・ND の明記だけ拒み、share-alike は `offeredUnder: CC-BY-SA-3.0` で行に残す（LICENSE §5）。
- `isPointPlace`: 型の一覧ではなく、settlement か Point の位置を持つかで決める。
- `usedSpan`: 各地点の dated location から使われた期間 `u` を持たせる。日付が無い地点は推測しない。
- `js/hist-places.js` の `nameShownAt(p, n, year)`: 名前の期間と地点の使われた期間の両方の中だけで描く。`u` の終端が 2000 以降なら 1700 年以降は基図に任せる。`u` が無い地点は名前の期間のみで、その閾値は近似（コメントに測定値を記載）。
- 読み込みは `scripts/histcities/pleiades-reduce.mjs` に 1 本化（`harvest.mjs` から移した。キャッシュ先は `INTMAP_HISTCITIES_CACHE` で変えられる）。
- 結果: 6,698 → 10,287 地点（+3,589）、名称 18,276 件。

## 2. 都市人口の照合

点で置ける地点を増やした結果、Babylon では史料が地区とする Eridu が都市人口の座標から約 24 m、集落 Babylon が約 402 m となり、既存の相互最近傍の照合から外れた。
地点表示には全収録種別を使い、都市人口との同一性の照合には Pleiades 自身が集落と分類した地点を使う。従来の 137 件を全件保持し、照合は 139 件になった。

## 3. 検査
`tests/hist-places-continuity-checks.test.mjs`: 3000 BCE〜2100 を掃引して、その年に地点が使われていた時だけ描かれることを、規則を読まない oracle で照合。1700 年以降に今使われている地点が出ないこと、報告された 6 地名、ライセンス、点で置ける条件。
