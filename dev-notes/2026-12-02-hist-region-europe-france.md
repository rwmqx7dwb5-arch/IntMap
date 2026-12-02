---
title: フランスの県（1870–1940）を TRF-GIS から描く——1900 年のフランスの被覆 1.7% → 全域
date: 2026-12-02
newsen: The historical map now draws the départements of metropolitan France for every year from 1870 to 1940, including the 1871 annexation of Alsace-Lorraine and its return in 1919 (TRF-GIS, Victor Gay, CC BY 4.0).
newsjp: 歴史地図に 1870〜1940 年のフランス本土の県を毎年描くようにしました。1871 年のアルザス＝ロレーヌ割譲と 1919 年の復帰も反映しています（TRF-GIS、Victor Gay、CC BY 4.0）。
---

〈依頼〉ヨーロッパ・ロシアの第 1 層の歴史行政区分を全時代埋める（地域分担 `hist-region-europe`）。最初の 1 本は、面積あたりで最も「一部だけ」だった第三共和政のフランス。

## 0. 測った

- 修正前（`data/hist-coverage-holes.json`、2026-11-21 の記録）: 本土フランスの第 1 層の被覆は 1886 年 0.2%・1900 年 1.7%・1914 年 1.7%・1938 年 1.9%（各約 1,000 セル）。OHM は県を第 2 層（L5）として持つだけで、第 1 層は空だった。
- 修正後（`--update`、2026-12-02）: 1886・1900・1914・1938 年とも本土フランスは穴の一覧から消えた（全域が第 1 層を持つ）。世界の陸地の被覆は 1900 年 66.01% → 66.41%（セル）、57.38% → 57.77%（面積）。
- `node scripts/hist-fidelity.mjs --year 1900 --in -5,42,8,51` で 1900 年の箱の中に 86 県（箱の外のコルスを除く 87 県のうち全部）が描かれることを列挙して確かめた。

## 1. 典拠

TRF-GIS Départements (1870–1940)（Victor Gay・TSE-IAST、Harvard Dataverse `doi:10.7910/DVN/ULQYM5`、v2.4）。ライセンスはデータセットの termsOfUse と README が CC BY 4.0（商用可）。年ごとに shapefile 1 枚（RGF93 Lambert-93、proj4 で WGS84 へ）と、その年の名簿（アクセントつきの正式名、ISO-8859-1）。収穫器は `scripts/histsurveys/trfgis.mjs`（出版元の記録＝`data/hist-admin-surveys.js`。復元ではない）。出典ページ（`js/reference-data.js`）と束の `sources.trfgis.retrievedAt` に取得日を持たせた（`.agents/rules/data-licence-policy.md` §2-1）。

## 2. 史実との突き合わせ

71 年分の形は 3 配置に畳まれる: 1870（89 県）・1871–1918（87 県）・1919–1940（90 県）。

- フランクフルト条約（1871-05-10）: Bas-Rhin・Haut-Rhin・Moselle・Meurthe は 1870 年だけ。Meurthe-et-Moselle と Territoire de Belfort が 1871 年から。Vosges も 1871 年に形が変わる（Schirmeck・Saales の小郡の割譲）——出版元の形がそのとおりに変わっている。
- ヴェルサイユ条約後の 1919 年から Bas-Rhin・Haut-Rhin・Moselle が県として戻る。
- 出版元は年単位なので、日付は年精度のまま（1871 年の割譲を 5 月 10 日とは書かない）。系列の端（1870 の始まり・1940 の終わり）は「出版元の範囲」と根拠つきで derived にし、県が 1870 年に設置された・1941 年に廃止されたとは言わない。
- 束の組み立て器の譲り（既存の仕組み）で、コルスは 1900 年から OHM が答え、アルザス＝モーゼルは 1940 年の事実上の併合から OHM の行が答える。

## 3. ついでに直したもの

RISTAT（ロシア帝国 1897 年）が Dataverse v4.0 でファイル名を「Russian Empire 1897 - Provinces」から「provinces_1897.gpkg」に変え（大きさは同じ 1,265,664 バイト）、`--fetch` が止まっていた。収穫器は両方の名前を受け、照合はこれまでどおりチェックサムで行う。

## 4. 残り（次の PR）

- 1941–1942 年のフランス（TRF-GIS は 1940 年まで、`FRA-departements-1943` の調書は INSEE の変更一覧が始まる 1943 年から）。
- 1790–1869 年の県（Tarn-et-Garonne 1808・Savoie と Nice 1860・Menton 1861 など、外周の変化は少ない）。1870 年の形を遡らせる区間を変更の記録で切る。
- 第 2 層（郡・小郡）は TRF-GIS の Arrondissements・Cantons の各データセット。

## 5. 検査

`tests/hist-region-europe-france-checks.test.mjs`（各年の県の数、1871・1919 年の配置の変化、系列の端が derived であること、出典の CC BY 4.0 と取得日）・`npm run check:histsurveys`・`npm run check:histfidelity`。
