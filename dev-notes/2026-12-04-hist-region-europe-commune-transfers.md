---
title: フランス5県の1943〜1975年の概略境界を復元する
date: 2026-12-04
newsen: The historical map fills gaps for five French departments between 1943 and 1975 and labels boundaries affected by commune transfers as approximate.
newsjp: 歴史地図で1943〜1975年のフランス5県の空白を補いました。自治体の移管で当時と異なる箇所がある県境は概略として表示します。
---

〈依頼〉フランスの県調書で、自治体単位の境界差のために県全体を保留していた記録を見直す。

## 県と期間

INSEE の COG 2026 にある自治体異動13,734行を照合した。現行の県境で生じる既知の差を、県ごと・期間ごとに輪郭の注記に残す。面積は自治体資料または IGN ADMIN EXPRESS の自治体ポリゴンを Lambert-93（EPSG:2154）で測った値。COG が扱うのは自治体の異動で、地籍の筆界調整にはこの照合が及ばない。 [INSEE 自治体異動表](https://www.insee.fr/fr/statistiques/fichier/8740222/v_mvt_commune_2026.csv) [IGN ADMIN EXPRESS](https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_ADMIN-EXPRESS)

| 県 | 期間 | 現行の概略線と当時の既知の差 |
|---|---|---|
| カルヴァドス | 1943〜1975年 | 当時カルヴァドス県だったポン＝ファルシー（プレーヌ＝ズーヴルを含む）13.45 km²を欠く |
| マンシュ | 1943〜1975年 | 当時カルヴァドス県だった同じ13.45 km²を含む |
| エーヌ | 1973年8月31日まで | 当時エーヌ県だったエスコーフール3.05 km²とジェルニクール7.49 km²を欠く |
| エーヌ | 1973年9月1日から | ジェルニクール7.49 km²を欠く |
| マルヌ | 1974年12月31日まで | 当時エーヌ県だったジェルニクール7.49 km²を含み、当時マルヌ県だったサント＝リヴィエール7.50 km²を欠く |
| マルヌ | 1975年1月1日から | ジェルニクール7.49 km²を含む |
| ノール | 1973年8月31日まで | 当時エーヌ県だったエスコーフール3.05 km²を含む |

エスコーフールは1973年9月1日にノール県へ、サント＝リヴィエールは1975年1月1日にオート＝マルヌ県へ移った。該当する県の記録は同日に切り替え、ノール県の既存の後半区間はそのまま使う。ジェルニクールの移管は2016年12月31日、ポン＝ファルシーの移管は2018年1月1日。両日とも調書の範囲より後なので、1943〜1975年は現行輪郭との差として記録する。 [INSEE 自治体異動表](https://www.insee.fr/fr/statistiques/fichier/8740222/v_mvt_commune_2026.csv) [ジェルニクールの移管政令](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000033724076) [ポン＝ファルシーの移管政令](https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000036266882) [ポン＝ファルシーの面積](https://www.tessybocage.fr/wp-content/uploads/2024/01/tessypotin_2018.pdf#page=12)

ポン＝ファルシーの移管面積はカルヴァドス県の約0.243%、マンシュ県の約0.226%。同じ土地を二つの側から測った割合である。 [県面積表](https://www.bnsp.insee.fr/ark%3A/12148/bc6p074f7r7/f1.pdf#page=129)

## 検査

調書の未解決は28件から23件になった。部品の所属と区分数を調書検査で確かめ、移管日の前後で注記が切り替わることを回帰検査する。
