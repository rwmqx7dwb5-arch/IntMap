---
title: アイルランドとチェコスロヴァキアの歴史行政区分を復元する
date: 2026-12-04
perf-growth: dist.total, dist.data
newsen: Chronos adds counties and county boroughs in the Irish Free State and Czechoslovakia’s regions and separately administered Prague.
newsjp: Chronos にアイルランド自由国の行政県・特別市と、チェコスロヴァキアのチェコ側の州・首都プラハを追加します。
---

## アイルランド

[中央統計局の1926年国勢調査GIS](https://www.arcgis.com/home/item.html?id=1cee7c92caf44a12a6883ef3c0dd87b1) の県のポリゴンから、[同じ調査の都市・農村区](https://www.arcgis.com/home/item.html?id=ed605b0a276b4edd9bbeda5004312c93) を用いてコーク、リムリック、ウォーターフォードの特別市を分離した。原典の座標系は Irish Transverse Mercator。行政県27、特別市4（ダブリンを含む）の面積が重複しない表現を作った。各境界の有効期間は、1979年までの国勢調査報告と、変更のあった区域の施行日で区切る。

[Civgraph に収録された Birch・Matthews の区・地区GIS](https://civgraph.net/api/v1/catalogue?slug=eds-roi-1936) の5つの版を合成し、1931年4月に郊外地域が加わったダブリンを復元した。特別市1936年の面積は約18,769エーカーで、[国勢調査の18,740エーカー](https://www.cso.ie/en/media/csoie/census/census1936results/volume1/C_1936_Vol_1.pdf#page=58) との差は約0.15%。1941年の Crumlin 移管は、二つの版を重ねると約41.77 haで、法令の100エーカー2ルードと同じ位置に当たる。Howth は1942年8月24日の指定日以後に特別市に入り、1946年の調査が示す面積21,906エーカーに対し、GISでは21,913エーカー。拡張の施行日は次の原典で確認した。

- [1930年法第17条](https://www.irishstatutebook.ie/eli/1930/act/27/section/17/enacted/en/html)
- [Crumlin の1941年法](https://www.irishstatutebook.ie/eli/1941/prv/1/enacted/en/print.html)
- [Howth の1942年施行令](https://www.irishstatutebook.ie/eli/1942/si/372/made/en/html)
- [1953年のダブリン境界拡張令](https://www.irishstatutebook.ie/eli/1953/prv/1/enacted/en/print.html)
- [Rathmichael の1957年11月1日のウィックロー県移管](https://www.irishstatutebook.ie/eli/1957/si/214/made/en/html)

地方選挙区の区割りを行政境界に読み替える場合、特別市の移管後も選挙区の所属が変わらない事例がある。1944年以後のウォーターフォード、1950年以後のリムリック、1965年以後のコークは、現在確認した版のWARD欄では発効直後の形状を再現できない。各市と周囲の県は、1926年の線が法的に有効だった期間で止める。

## チェコスロヴァキア

[カレル大学 UrRlab の1950年国勢調査用州GIS](https://www.arcgis.com/home/item.html?id=df32702b981b4521ac3b1f481190525f) は13州を持つが、独立していたプラハ市の地面をプラハ州に内包する。[同じ研究室の国勢調査用16市区](https://services1.arcgis.com/LPm07959azIAvFRD/ArcGIS/rest/services/urrlab_historicky_gis_praha/FeatureServer/8) を合成して市域を171.74 km²と測り、州からそのポリゴンを引いた。プラハ都市計画研究所の資料は1922年の約171.6 km²、独立したベクターは172.11 km²で、二つのGISの面積差は0.69 km²。[プラハ都市計画研究所の境界レイヤー](https://gs-pub.praha.eu/arcgis/rest/services/urk/vyvoj_prahy/MapServer/12)

[チェコ統計局の行政区画史](https://csu.gov.cz/docs/107508/8bc22eb2-b0bd-8ff2-1256-dd9373457cd4/13n106cd1.pdf#page=13) と州GISの基図が一致する1949年2月1日から描く。州域を変更した[1950年政令第199号](https://psp.cz/sqw/sbirka.sqw?cz=199&r=1950) は1951年1月1日から施行されたため州の図は前日まで。市域は1960年7月1日の改革まで確認できる。今回のGISはスロヴァキア側の州を含まない。[チェコ統計局のプラハ市境界史](https://csu.gov.cz/produkty/13-1135-08-2001_az_2007-2_1_uzemni_a_administrativ__vymezeni_prahy)
## 地図と面積

公式史料の概要生成は固定コミットの [Developer build](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47375931128) で実行した。CSO 31、Civgraph 9、UrRlab 14の合計54件で、既存分と合わせて536件。[精密化](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47378728897) は旧版の索引ハッシュを照合して136チャンクを追加した。[配信用台帳](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47378728874) は同一リビジョンで生成した。

当時の国域に対する Chronos の面積被覆は、アイルランド自由国の1926年と1938年が0→99.28%、1950年が0→92.87%、1975年が0→79.95%、1978年が0→75.81%。チェコスロヴァキアの1949年と1950年は0→61.13%で、プラハ市は周囲のプラハ州と行政上独立している。残る面積の大部分はスロヴァキア側にある。面積は国土の位置に応じて点を面積加重した台帳値であり、個々の境界線の位置は原典でも照合した。

アイルランドとチェコスロヴァキアの複数の版を含む詳細区分の追加で公開アーカイブの展開内容が直前の共有版より31,457,829バイト増える。追加は該当地点・年代で要求される区分と歴史タイルにあり、起動時の全世界データの先読みはない。
