---
title: フランスの5件のコミューン移管を発効日と地理形状で復元する
date: 2026-12-04
newsen: The historical map follows five dated French commune transfers, using official IGN outlines for the land that changed departments.
newsjp: 歴史地図が、フランスの5件のコミューン移管を発効日と公式の地理形状に沿って描きます。
---

〈依頼〉フランスの歴史県境について、資料で確認できるが従来の県単位の部品で表せなかった移管を反映する。

| 区域 | 発効日 | 移管元 → 移管先 | 公式部品の面積 |
|---|---|---|---:|
| Escaufourt | 1973-09-01 | Aisne → Nord | 3.05 km² |
| Frettes | 1974-07-01 | Haute-Marne → Haute-Saône | 16.74 km² |
| Sainte-Livière | 1975-01-01 | Marne → Haute-Marne | 7.50 km² |
| Gernicourt | 2016-12-31 | Aisne → Marne | 7.49 km² |
| Pont-Farcy（Pleines-Œuvresを含む） | 2018-01-01 | Calvados → Manche | 13.57 km² |

前4件は IGN ADMIN EXPRESS COG 2026 の旧コミューン形状、Pont-Farcy は移管前の ADMIN EXPRESS COG 2017 の詳細版を使用。発効日は INSEE の自治体異動表と政令で確認した。既存の県外周から移管区域を差し引き、調書が日付ごとに所属を与える。1976年に終わる既存の全国調書から、後年に移管した2組の県だけを対象にした調書へ途切れずにつなぐ。 [IGN 2026](https://www.data.gouv.fr/datasets/admin-express-admin-express-cog-admin-express-cog-carto-admin-express-cog-carto-pe-admin-express-cog-carto-plus-pe) [IGN 2017](https://www.data.gouv.fr/datasets/admin-express-cog-2017-2018-france-entiere) [INSEE 自治体異動表](https://www.insee.fr/fr/statistiques/fichier/8740222/v_mvt_commune_2026.csv) [Gernicourt の政令](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000033724076) [Pont-Farcy の政令](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000036266882)

旧コミューンごとの代表点を使って前後の所属を照合した。ジェルニクールとポン＝ファルシーは、移管日から既存の局所補正を通じて IGN の現行県境へつなぐ。補正には現行の穴埋め図形との接続地も含め、旧県の輪郭への逆戻りと偽の飛地を解消する。対象県を結合した外周と、対象外89県の形状を照合した。移管日と1976年の調書境界を回帰検査に含めた。自治体未満の筆界変更は INSEE の異動表の対象外となる。

## 1851年のバス・ピレネー県

IGN の BD CARTO État-major から、1851年の野外測量で裏づけられるバス・ピレネー県の外周と、隣のオート・ピレネー県に属する二つの飛び地を収録する。飛び地は同じ図葉に含まれるオート・ピレネー県側の面で所属を確かめ、ポーと両飛び地で縮小版と原典座標の判定が一致することを検査した。A.2 の面を EPSG:2154 から WGS84 へ変換し、原形を高精細版に保持する。飛び地の歴史的な面積は合計42.34 km²で、現行輪郭との差の面積は2.28 km²。資料に収録された野外測量年の1年に使用し、県境の成立・消滅日としては扱わない。北側の飛び地の境界には、IGN が図葉の接続と記録した合計約22 mを含む。[IGN データ](https://www.data.gouv.fr/datasets/bd-carto-r-etat-major) [IGN 仕様書](https://geoservices.ign.fr/sites/default/files/2021-07/DC_DL_BDCARTO_EM_1-0.pdf#page=5)
