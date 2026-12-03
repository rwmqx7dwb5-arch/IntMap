---
title: 2020 年以後の変更を、今の線を保ったまま一件残らず捕まえる（A 案）
date: 2026-12-04
---

## 決まっていること（親セッション経由の利用者の決定）
- A 案: 2019 年より後は今の線で描く（js/time-borders.js `modernAt` の `year > CS_MAX`）。この規則と、それに依る 4 か所（js/compare.js、js/atlas-examples.js、js/place-history.js、js/atlas-metrics.js）は変えない。
- 条件: 2020 年以後の変更を読む源を `localCourses` だけにしない。ISO 3166-1/-2 の改定、Wikidata の P571/P576（国と第一級区画）、OpenHistoricalMap の start/end を読む。実際に起きた変更は必ず捕まえる。事実上の支配と法的な主張は分けて扱う。

## 測ったこと（2026-12-04）
- Wikidata（国・承認の限られた国家・第一級区画、P571/P576 が 2020-01-01 以後）: 133 件。
  - Artsakh の州の廃止（2020-11〜2024-01）。
  - ロシアの「Kherson / Zaporozhye / Luhansk / Donetsk」編入（2022-09-30 / 10-04）。
  - ノルウェーの県の統合（2020）と分割（2024）、南スーダン（2020）、チェコ、ラトビア、カザフスタン、ブルンジ、アルジェリア、韓国など。
- OpenHistoricalMap（admin_level 2〜4、start/end が 2020 年以後）: 79 件。
  - 国のレベルは、改名（Türkiye、Barbados、Afghanistan、Syria、Naoero）と、境界の変更 2 件（Greenland と Canada の 2023-12-19 Hans Island、Greece の 2021-01-20）。
  - Artsakh とロシアの編入は、OpenHistoricalMap には無い。源を 1 つに絞ると取りこぼす。

## 設計
1. 検出（scripts/build-present-changes.mjs → data/present-changes.json `found`）: 3 つの源を読む。国・日付・何が起きたかに正規化し、源ごとに印を付ける。
2. 判定（同じファイルの `reviewed`）: 国と日付でまとめた単位ごとに、種類を 1 つ決める。それぞれに history と出典を付ける。
   - `boundary` 描かれている線が動いた。localCourses の id か区画の行の id で、どう描くかを名指す。
   - `claim` 法的な主張で、国際的に承認されていない（2022 の編入宣言）。今の線のまま。
   - `control` 事実上の支配の変化（2020 のナゴルノ＝カラバフ）。国境としては描かない。
   - `rename` 名前だけが変わった。線は変わらない。
   - `maritime` 海の境界。地図は陸の境界だけを描く。
   - `subdivision` 第一級区画の変更。区画の層の行で描かれるか、描かれないならその理由。
3. 門: 判定されていない発見、名指した描画が存在しない `boundary`、出典の無い判定を拒む。

## 進めた順
（作業ごとに追記する）
- 2026-12-04: 検出・判定・門・テストを入れた。263 件の発見を 129 の群にまとめ、すべて判定した（rename 39、control 13、claim 6、maritime 1、boundary 2、subdivision 68）。
  - 判定の文と出典は、発見そのもの（Wikidata の項目、OHM の relation、ISO の OBP）に、条約・決議・法令の名を足して書いた。
  - 上流が理由を書いていない OHM の変更（Texas/Oklahoma 2024、Noord-Brabant 2022）は、理由を推測せず「読んでいない」と書いた。

## この掃引で見つかった、まだ直していないもの
- Artsakh: OHM の戦後の残存部（r2748557）は、2020 年から終わりの日付なしで続いている。そのため共和国が解散した 2024-01-01 より後も、第一級区画として描かれている。直すには、data/hist-admin-edges.json の `spans`（紛争地の期間の審査、PR #1647）に end の端を足す。#1647 が main に入ってから行う。
- Hans Island（boundary、pending）: 2020〜2023-12-18 の国境は今の線のままで、島を分ける線が 3 年早く出る。描くには localCourses に「島の上に陸の境界がない」状態を足す必要がある。
- 第一級区画の変更 68 群のうち、同梱の行が当日に変わるのは 27 群（ISO の公表日の群は、同じ変更が実際に効いた日に描かれているもの）。ノルウェーの 2020 年の統合は、古い県が終わるだけで 2020〜2023 年の 11 県の行が無い。残りは、その期間に効いている行を描いており、変更そのものは描いていない（判定の `drawing` に、群ごとにそう書いた）。

## 出自の台帳（check:datagov）
- `GOVERNANCE` には、発行元・URL・ライセンス・鮮度の周期（Wikidata の周期）を値として書いた。
- 取得日・生成日・行数・期間などの 14 の面は、data/governance-ledger.json に「未宣言」として記録した（`--update`）。
  - 理由：これらは取得のたびに変わる値で、ビルダーの静的な宣言には書けない。取得日はファイル自身の `retrievedAt` が持ち、件数は `counts` が持つ。ほかのビルダーが台帳に記録している面と同じ構造である。
