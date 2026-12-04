---
title: 北マケドニアの80自治体とスコピエ市の地籍境界
date: 2026-12-05
newsen: Chronos adds North Macedonia’s 80 municipalities and the City of Skopje from 2015, using official cadastral boundaries.
newsjp: Chronos に2015年以降の北マケドニアの80自治体とスコピエ市を地籍境界で追加します。
---

[2014年版の統計年鑑の図 M2](https://www.stat.gov.mk/Publikacii/PDFSG2014/02-ZivotnaSr-Environment.pdf#page=17) は、2014年初めにヴラネシュティツァ、ドルゴヴォ、ザヤス、オスロメイを別の自治体として描く。[2015年版の図 M2](https://www.stat.gov.mk/Publikacii/PDFSG2015/02-ZivotnaSr-Environment.pdf#page=17) は4自治体がキチェヴォに統合された80自治体を2015年1月1日付で示す。[2019年版](https://www.stat.gov.mk/Publikacii/SG2019/02-ZivotnaSr-Environment.pdf#page=17) と [2021年国勢調査](https://makstat.stat.gov.mk/PXWeb/pxweb/en/MakStat/MakStat__Popisi__Popis2021__NaselenieVkupno__PodatociNaselenie/T1502P21.px/) でも同じ編成を確認した。[自治体の領域を定める法律](https://ldbis.pravda.gov.mk/PregledNaZakon.aspx?id=9370) と [2014年の改正](https://portal.mdt.gov.mk/post-body-files/zakonii-file-U0Il.pdf#page=1) を照合した。統合後の地籍境界を使い始める日は、年鑑の図で確認できた2015年1月1日とした。8統計地域はこの資料の自治体の範囲外にある。

[不動産登記庁の固定版](https://data.gov.mk/dataset/42e75d58-0d06-493f-be5f-cf94476e1d63/resource/bb355b9a-29f8-40e8-9d7c-96b92e76ea00) の80自治体は登録番号 MaticenBro で区別する。番号を持たないオフリド湖とシュピリェ湖の独立した水面レコード2件は行政面に数えない。[国の測地変換](https://ica-abs.copernicus.org/articles/6/297/2023/ica-abs-6-297-2023.pdf#page=2) を適用すると、スコピエ中心部の Centar の座標が [市の GIS](https://gisportal.skopje.gov.mk/arcgis/rest/services/OUT/Hot_islandsSkopjeCel/MapServer/0) に対して約5.5 mに収まる。広域向け既定変換では約1.6 kmずれた。

スコピエ市は10自治体とともに法定の地方自治を担う。[欧州評議会の地方自治調査](https://search.coe.int/cm?i=09125948802b0dbf) と市の GIS で所属を照合し、10自治体の地籍境界を結合して市の外周を作った。市の面積は元の地籍座標で571.52 km²。市の GIS との交差面積を和集合の面積で割ると99.87%。[Eurostat の2019年自治体地図](https://gisco-services.ec.europa.eu/distribution/v2/lau/lau-2019-files.html) との比較で80自治体すべてが一対一で対応し、重なり率は自治体別の中央値97.74%、面積の合計で98.90%。両地図は沿岸の湖面の割り当てに差があるため、地籍境界を出荷する。

2019年のスコピエでは、現代タイルが地区や名称を欠いていても史料の境界と名前が取り除かれていた。現在も続く公刊測量図は、実際に現代タイルの線が重なる部分だけを現代の線に替える。名称は同名の現代ラベルが区分内にある場合に替える。市、地元自治体、出典欄を共通の歴史レイヤーで確認する。
