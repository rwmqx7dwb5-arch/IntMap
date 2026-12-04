---
title: フランスの県（1870–1940）を TRF-GIS から描く
date: 2026-12-02
newsen: The historical map now draws the départements of metropolitan France for every year from 1870 to 1940, including the 1871 annexation of Alsace-Lorraine and its return in 1919 (TRF-GIS, Victor Gay, CC BY 4.0).
newsjp: 歴史地図に 1870〜1940 年のフランス本土の県を毎年描くようにしました。1871 年のアルザス＝ロレーヌ割譲と 1919 年の復帰も反映しています（TRF-GIS、Victor Gay、CC BY 4.0）。
---

〈依頼〉ヨーロッパ・ロシアの第 1 層の歴史行政区分を全時代埋める（地域分担 `hist-region-europe`）。最初の 1 本は、面積あたりで最も「一部だけ」だった第三共和政のフランス。

## 0. 測った

同じ 0.25° 格子で TRF-GIS の有無を切り替え、フランスの主領域（CShapes）を面積で比較した。

| 年 | 追加前 | 追加後 | 増分 |
|---|---:|---:|---:|
| 1886 | 0.19% | 99.50% | +99.31 ポイント |
| 1900 | 1.80% | 99.50% | +97.70 ポイント |
| 1914 | 1.80% | 99.50% | +97.70 ポイント |
| 1938 | 2.05% | 99.71% | +97.67 ポイント |

沿岸補正の 3 セルは 0% → 35.55%（面積）。対象外の 1850 年と 1950 年の値は同じ。1900 年の世界集計は 66.55% → 66.95%（セル）、58.01% → 58.41%（面積）。

- `node scripts/hist-fidelity.mjs --year 1900 --in -5,42,8,51` で、当時の TRF-GIS の 87 区分のうち、この範囲と交差する 86 区分を列挙した。コルスはこの範囲の外にあり、1900 年以降は OHM の記録が受け持つ。

## 1. 典拠

TRF-GIS Départements (1870–1940)（Victor Gay・TSE-IAST、Harvard Dataverse `doi:10.7910/DVN/ULQYM5`、v2.4）。ライセンスはデータセットの termsOfUse と README が CC BY 4.0（商用可）。年ごとに shapefile 1 枚（RGF93 Lambert-93、proj4 で WGS84 へ）と、その年の名簿（アクセントつきの正式名、ISO-8859-1）。収穫器は `scripts/histsurveys/trfgis.mjs`（出版元の記録＝`data/hist-admin-surveys.js`。復元ではない）。出典ページ（`js/reference-data.js`）と束の `sources.trfgis.retrievedAt` に取得日を持たせた（`.agents/rules/data-licence-policy.md` §2-1）。

## 2. 史実との突き合わせ

71 年分の形は 3 配置に畳まれる。1870 年は 89 区分、1871–1918 年は 87 区分、1919–1940 年は 90 区分。

- フランクフルト条約に伴う割譲を境に、年次配置では Bas-Rhin・Haut-Rhin・Moselle・Meurthe が外れ、1871 年から Meurthe-et-Moselle と Territoire de Belfort が現れる。Vosges も Schirmeck・Saales の小郡の割譲で形が変わる。ベルフォール領は 1871 年から県に相当する行政単位として描き、正式な県設置は 1922 年。[フランクフルト条約](https://mjp.univ-perp.fr/traites/1871francfort.htm)・[ベルフォール県立文書館の年表](https://archives.territoiredebelfort.fr/media/3e51b0ce-82ae-44ee-ba67-97872c905038.pdf#page=49)
- Bas-Rhin・Haut-Rhin・Moselle は 1919 年の年次配置から復帰する。フランスで移行制度を定めた法律は 1919-10-17。[Légifrance の立法ガイド](https://www.legifrance.gouv.fr/contenu/Media/files/autour-de-la-loi/guide-de-legistique/2025_10_06_fiche_3.7.1_alsace-moselle.pdf#page=1)
- 元の輪郭は IGN の GEOFLA 2011 のコミューン境界を用いた歴史的な所属の再構成。コミューンの境界自体の変遷などは原典の輪郭にも残る制約。[Victor Gay, *Mapping the Third Republic*, §2.2](https://doi.org/10.1080/01615440.2021.1937421)
- 出版元は年単位なので、日付は年精度のまま（1871 年の割譲を 5 月 10 日とは書かない）。系列の端（1870 の始まり・1940 の終わり）は「出版元の範囲」と根拠つきで derived にし、県が 1870 年に設置された・1941 年に廃止されたとは言わない。
- 束の組み立て器の譲り（既存の仕組み）で、コルスは 1900 年から OHM が答え、アルザス＝モーゼルは 1940 年の事実上の併合から OHM の行が答える。

## 3. ついでに直したもの

RISTAT（ロシア帝国 1897 年）が Dataverse v4.0 でファイル名を「Russian Empire 1897 - Provinces」から「provinces_1897.gpkg」に変え（大きさは同じ 1,265,664 バイト）、`--fetch` が止まっていた。収穫器は両方の名前を受け、照合はこれまでどおりチェックサムで行う。

## 4. 残り（次の PR）

- 1941–1942 年のフランス（TRF-GIS は 1940 年まで、`FRA-departements-1943` の調書は INSEE の変更一覧が始まる 1943 年から）。
- 1790–1869 年の県（Tarn-et-Garonne 1808・Savoie と Nice 1860・Menton 1861 など、外周の変化は少ない）。1870 年の形を遡らせる区間を変更の記録で切る。
- 第 2 層の典拠は [TRF-GIS Arrondissements](https://doi.org/10.7910/DVN/98ERPB) と [TRF-GIS Cantons](https://doi.org/10.7910/DVN/U85RSZ)。

## 5. 検査

`tests/hist-region-europe-france-checks.test.mjs`（各年の区分数、1871・1919 年の配置の変化、系列の端が derived であること、出典の CC BY 4.0 と取得日）・`npm run check:histsurveys`・`npm run check:histfidelity`。

海岸除外マークを調査束の 1,807 輪郭から再生成し、範囲外参照 233 件を解消した。拡大時の詳細線は調査束の全 222 行で原典と照合でき、縮小時の輪郭に留めた行は 0。再生成後の `check:histlineprecision` は合格した。

## 6. 詳細線の公開準備で確認した差

中断前に生成した詳細線は作業場に残っていた。内容のハッシュは `c43a26f7caa0` で、同じハッシュの GitHub Release は見つからなかった。最初に精度検査が落ちた原因は、地方区分の穴埋めに詳細線を加えた時点より前の資産を基点にしていたことだった。独立公開の候補は、トルコとオーストラリアの地方区分を含む公開済みの全世界資産を基点にし、TRF-GIS の詳細線だけを加えた。既存の復元・穴埋めと第3層の詳細線2,022行を保ち、TRF-GIS は95行すべてで詳細線を確認した。調査束全体は222行。

境界の継続性も世界30日分で再計測した。変化があったのは資料の対象年に入る4日で、1900年には史料で追跡できない現在の境界線が24,964 km減った。
