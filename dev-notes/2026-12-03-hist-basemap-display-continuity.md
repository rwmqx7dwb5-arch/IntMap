---
title: 過去の基図を Now と同じ CARTO スタイル（境界層なし）で描き、OSM 由来の層と 1850 年より前の国別統計を今と連続に扱った
date: 2026-12-03
newsen: Past dates now show the same base map as today, including roads, buildings and parks, and facilities and rail stay visible when you move the clock.
newsjp: 過去の日付でも今と同じ基図（道路・建物・公園を含む）で表示され、時計を動かしても施設や鉄道の層が消えなくなりました。
---

〈依頼〉過去の基図が道路・地形・地名を含む絵で出ない／OSM 由来の層が過去で丸ごと消える／1850 年より前で全世界の統計が今の値へ戻る、の 3 つを直す。

## 1. 基図
- 前回は陸と海を CARTO の実測色に揃えたが、道路・建物・公園の絵は過去のどこにも出なかった。CARTO のラスタは自身の公開スタイルから描かれているので、
  同じスタイルを CARTO のベクタタイル（CORS 可・鍵不要）で描き、`boundaries` と symbol の層だけを除いた（`js/historical-basemap.js` の `convert`）。
  Now のラスタと過去の絵が同じスタイルになり、スタイルが更新されても一緒に動く。取得前・失敗時は実測色の平面。
- 出典表記は CARTO を足した（`js/carto-basemap.js`）。比較窓（`js/compare.js`）も同じ層。

## 2. 層の時間保留
- OSM 由来の `OSM` 宣言に `presentStands` を付けた（fac-dl-osm*・beta-dl-bldg3d・beta-dl-rail・ox-oxrail/oxsea・基図の OFM 行）。**これは歴史的主張を含む**:
  病院や発電所を 1800 年に描くのは、地物ごとの日付が無いことの帰結で、凡例が「現在の一覧」と述べる。反例になる地物日付（OSM `start_date`）が取り込まれたら絞る。
- ダム・海底ケーブル・データセンター（日付なし）、世界遺産（登録年＝制度）は直していない。

## 3. 国別統計
- `js/time-countries.js`: 系列の最初の年より前で、全世界を今の値へ戻していた（`restore()`）のをやめ、各国の値を出典の印ごと消す（`clearFigures`）。名前は
  `js/time-borders.js` が同じ床より前で時代名を出さないので現代のまま。`tests/history-countries-registry-checks.test.mjs` に追加。

## 4. 検査
`tests/hist-basemap-continuity-checks.test.mjs`（CARTO スタイルから境界層を除いて描く・Now に戻すと外れる）、`engine-basemap`・`world-at-time` を更新。

## 追補: 候補 PR の 3 件の修正

- **1800 年の遅れて届いた国の行**: マッダソンの下限より前では `curYear` が null のままなので `reapply()` が何もせず、遅れて届いた行が今日の GDP を持っていた。`_imTimePreWB` と時計の年が一致する間は `clearFigures()` を行う。テスト `a country row that arrives late…`。
- **暗いテーマの沖合の色**: 暗い基図のラスターは描画側で彩度・コントラスト・明度下限の補正を受ける（`js/app-body.js`）。ベクタには同じ補正が無いので、スタイルの色に MapLibre のラスターと同じ式を当てた（`#2c353c → #384650`、`#0e0e0e → #121212`）。代替の平面色も同じ値。
- **スタイルの到着競合**: 到着時は呼び出し時の引数ではなく `window._applyBorders()`（いまの状態）で描き直す。Now へ戻った後に届いても過去の基図を描かない。比較窓は `applyBase()` から自分を呼び直す輪になっていたので、テーマごとに 1 回だけ問い合わせる。
- **CI**: スタイル URL とキーの読み出しは `js/carto-basemap.js` が持つ（グローバル読みは 1 のまま）。`basemaps.cartocdn.com` と `tiles.basemaps.cartocdn.com` を `scripts/outbound-hosts.json` と接続台帳に開示。取得は 8 秒で打ち切る。

グローバル読み（`check:surface`）: `window.cartoStyleJSON` と `window.cartoVectorTiles` を `js/historical-basemap.js` が読む（各 2 か所、読む側が通常スクリプトで import できない。CARTO の鍵・URL の持ち主は `js/carto-basemap.js` の 1 か所のまま）。

## 追補2: 本番で見つけた比較窓の欠け

本番で 1920 の比較窓を開くと、CARTO の層が `cmp-cd-background` の 1 枚しか載らず、道路・鉄道・建物・公園が出なかった（地面・水域・川の 3 枚だけ）。「テーマごとに 1 回だけ問い合わせる」旗が、最初の失敗（1 枚の追加が例外で、残りを巻き込んだ）の後の再試行を止めていた。層を 1 枚ずつ試し、旗をやめて「この回で何かを載せたときだけ `applyBase()` を呼ぶ」（次の回は何も載せず、輪は終わる）に直した。載せた CARTO の層は一覧に残り、年代を離れると隠れる。

## 追補3: 追補2 の直しが比較窓を固めた（本番で観測）

追補2 は「この回で載せたときだけ `applyBase()`」を `layers.has(id)` の否で決めていた。比較窓の地図は、style が受け取っていない（待ち行列にある）層を `has()` が見ないので、毎回「載っていない」と答えて再度載せ、`then` → `applyBase` → `then` の鎖が microtask のまま途切れず、ページが固まった（1920 で `setTime` の後に応答しなくなる）。載せた id は窓自身の一覧（`_eraAdded`）に持ち、問い合わせは `has()` ではなくその一覧に対して行う。
⚠ 教訓: 非同期の鎖を止める条件は、その鎖自身が変える状態で測ってはならない。本番で測るまで気づけなかったので、比較窓の層は検査（jsdom ではなく実エンジン）でも守る必要がある。残り作業。

## 追補4: 比較窓に CARTO の層が載らなかった本当の原因

比較窓の地図には、すでに `cmp-carto`（Voyager のラスタ基図）という名の source がある。過去の基図の CARTO ベクタ source を同じ名前で足そうとして、`hasSource` が真のため足されず、ベクタの層はラスタ source を指して全部黙って捨てられていた（エンジンの `addLayer` は例外を握りつぶす）。`background` だけが source を持たないので載った。本番の比較窓で名前を変えて足すと 63 層のうち 62 が載ることを確かめた（残る 1 層は既にある）。source は `cmp-carto-v` にした。
⚠ 追補2・3 の「層ごとの例外」「`has()` の遅れ」は原因ではなかったが、`_eraAdded` による再入の止めは残す（`addLayer` が例外を返さない以上、`has()` の結果に鎖を委ねてはならない）。
