---
title: 過去の日付でも基図の色と道路・鉄道・海岸・地名を今と同じにした
date: 2026-12-02
newsen: Moving the clock to a past date no longer recolours the base map or removes its roads and railways.
newsjp: 時計を過去へ動かしても、基図の色が変わったり道路・鉄道が消えたりしなくなりました。
---

〈依頼〉過去だからという理由で、今と変わっていない所まで一括で消す・替える欠陥を直す（基図・道路・地名）。

## 0. 測った（本番 2026-12-02）
- 2023 年は `IntMapTimeBorders.active()` が false で、基図は Now と同じ `layer-dark-nl`。**道路を消していたのは別の経路**: `js/layer-time-kernel.js` が
  `cb-roads`/`cb-rail2`（OFM タイル）を宣言 `snapshot`（現在のみ）として「unstated」と判定して取り下げ、`ref-roads`/`ref-rail`/`ref-admin1` が none になっていた。
- 1900 年など国境が違う日付では CARTO ラスタ（国境焼き込み）を OFM の物理基図に替えていたが、色が CARTO と違い（地被の着色つき）陸と海の色が変わった。
  CARTO の light/dark nolabels タイルの画素を数えて陸・海の色を得た（明 fafaf8/d4dadc・暗 0e0e0e/2c353c）。

## 1. 直し
- `js/layer-time.js`: snapshot に `presentStands`（今の描き方が過去にも立つ）を足し、判定は `carried`（描く・そう述べる）。`js/layer-time-decl.js` の OFM 行に付与。
  役目を引き継ぐもの: 道路・鉄道が過去で描かれ、凡例が「今と同じ描き方」と述べる。
- `js/historical-basemap.js`: 陸・水を CARTO と同じ色にし、地被の層を外した（Now の CARTO 地図に地被の着色は無い）。

## 2. 検査
`tests/hist-basemap-continuity-checks.test.mjs`（色が Now と同じ・2023/1900 で道路が carried）、`world-at-time`・`engine-basemap` を更新。

## 3. 他セッションの持ち分（直していない）
- 地方名（Bavaria 等）は `ofm-admin1` が `js/time-admin1.js` の `presentNames` に従って隠れる側で、地方区分セッションの持ち分。`js/place-labels.js` の旗は触っていない。
- 国名・国境は `time-borders.js` の持ち分。
