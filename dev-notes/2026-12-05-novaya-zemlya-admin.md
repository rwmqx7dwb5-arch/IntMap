---
title: ノヴァヤゼムリャを帝政期の行政地図で復元する
date: 2026-12-05
newsen: The map can show the Novaya Zemlya islands administered by the Arkhangelsk Governorate in the late imperial period, with provenance for the administrative affiliation and the reference coastline.
newsjp: 帝政末期にアルハンゲリスク県が管轄したノヴァヤゼムリャを、行政所属と海岸線の典拠を添えて表示します。
---

- 元の1897年郡 GIS は諸島を欠いた。県の管轄は、州立文書館の編年 p.87、総督エンゲリハルトの1897年の現地記録、臨時政府の1917年ゼムストヴォ令附属書を照合した。郡の所属はこの修正の範囲外。既存県記録の1891-11-28から1917-11-07（排他的）まで、県の本土と別に諸島の出典を判定するので、本土資料がある年も諸島の欠損を補える。
- 大小6地物を Natural Earth Admin 1 / 1:10m、固定版 ca96624、RUS-2354 から取得。1909年海図で島の構成を照合し、現代の参照海岸線の範囲に限定する。座標の長方形は島を丸ごと選ぶ検査に用い、海岸線にはならない。元の楕円体面積は約80,777.5 km²。
- 検証点は北島 [60.1,75.2]、南島 [54.88,72.03]、対照にバレンツ海 [54,74.55] と対岸 [60.1,69.75]。

## オレンブルク県の輪郭

1897 年版 RISTAT と 1914 年の原図で、オレンブルク・オルスク・ヴェルフネウラリスク・トロイツク・チェリャビンスクの五郡を照合した。旧配信輪郭と比べ、史料輪郭には新たに 66,108 km² が入り、旧輪郭の 87,423 km² が外れる（WGS84 測地面積）。行政区分の線は照合できた期間に資料の輪郭を表示する。配信タイル 32 枚から階級と元の日付が一致した構成線を特定した。1869 年の軍用地図と設置令は先行期の照合に使い、1897 年版の輪郭は比較資料が揃った 1897 年から 1917 年の範囲に使う。[RISTAT](https://doi.org/10.34894/NQOASN)・[1914 年原図](https://tile.loc.gov/storage-services/service/gdc/gdcwdl/wd/l_/00/51/4/wdl_00514/wdl_00514.pdf#page=59)・[1869 年原図](https://pik174.ru/upload/iblock/db4/cp772sx1hf7e4tyy8vh2j1xnis3j4rp3.pdf#page=83)・[1865 年設置令](https://ogv.karelia.ru/issues/1865/023/1865_023.pdf#page=1)
