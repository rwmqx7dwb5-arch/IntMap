---
title: ロシア・ソビエト連邦社会主義共和国の境界変更を日付順に描く
date: 2026-12-05
newsen: Chronos dates the RSFSR's western border transfer and the separate administrative incorporations of Franz Josef Land and Victoria Island.
newsjp: Chronos がロシア・ソビエト連邦社会主義共和国の西部境界変更と、フランツ・ヨーゼフ諸島、ヴィクトリア島の行政編入をそれぞれの日付で描きます。
---

## 法令と輪郭

- 1926 年 12 月 17 日、既存の OHM 関係 2852409・2852408 はオレンブルクとオルスクの両方に同格の RSFSR を返した。元の形の差は北極圏に限られ、水面を含む外郭の面積は 37,015 km²。1925 年 10 月 16 日の決議に記された西部境界変更を、旧関係 2852409 と後続の 2964079 でつないだ。切替前だけの陸地は 706.04 km²、切替後だけの陸地は 27.37 km²。前後の実形は同じ構成線の座標を共有し、両側で確認した。ゴメリの 1926 年 12 月の移管は別件で、今回の西部 OHM 輪郭の版では依然として早く除かれている。[1925 年決議](https://docs.historyrussia.org/ru/nodes/399226)・[ゴメリ移管令](https://docs.historyrussia.org/ru/nodes/391656)
- 1926 年 4 月 15 日はソ連の北極領域宣言、1929 年 1 月 14 日は RSFSR によるフランツ・ヨーゼフ諸島のアルハンゲリスク県編入。県の執行委員会は 2 月 11 日に実務を移管した。ヴィクトリア島は 1932 年 8 月 29 日のソ連隊の上陸を経て、1933 年 3 月 2 日の行政令で北部地方執行委員会に加わった。国際関係と共和国内の行政区分は、それぞれの根拠と日付で読む。[1926 年宣言](https://docs.historyrussia.org/ru/nodes/286349)・[アルハンゲリスク州文書館の行政史 88 頁](https://gaao29.ru/fondy/%D0%90%D0%B4%D0%BC%D0%B8%D0%BD%D0%B8%D1%81%D1%82%D1%80%D0%B0%D1%82%D0%B8%D0%B2%D0%BD%D0%BE-%D1%82%D0%B5%D1%80%D1%80%D0%B8%D1%82%D0%BE%D1%80%D0%B8%D0%B0%D0%BB%D1%8C%D0%BD%D0%BE%D0%B5%20%D0%B4%D0%B5%D0%BB%D0%B5%D0%BD%D0%B8%D0%B5%2018-20%20%D0%B2%D0%B2.pdf#page=88)・[ヴィクトリア島の行政令](https://pubsrv.uraic.ru/ECD2/DX/0006556a.pdf#page=87)・[ノルウェー極地研究所の史料調査](https://cdm.ucalgary.ca/index.php/arctic/article/download/64131/48066/)
- 北極圏の OHM 構成線 11 本は z7 の配信データでいずれも海上線で、既存の行政線フィルターの対象外。行政ポリゴンには、海図第 1063 号と 1939 年の地図で確認した島を収録した。諸島の輪郭は Natural Earth 1:10m 5.1.2 版の 36 ポリゴンで約 15,483 km²、ヴィクトリア島は OHM の島の海岸線 way 27318622 で約 12.21 km²。海図は島と水域を識別する史料として使い、当時の氷河末端や微細な海岸線は確定していない。[1930 年海図](https://etomesto.com/map-arhangelsk_barentsevo-1930/)・[1939 年版](https://etomesto.com/map-arhangelsk_franca-iosifa-bsam/)・[Natural Earth](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-coastline/)・[OHM の海岸線](https://www.openhistoricalmap.org/way/27318622)

## 生成と照合

既存束を控え、`build-hist-admin1.mjs --reviewed-geometry` のあとに `build-border-detail.mjs --reindex-reviewed hist-admin1 --was <既存束>` を実行する。西部の詳細線は旧束の両端の実測点に接続し、変更範囲の外側の詳細線を再利用する。原典の抽出ハッシュ、接続点、対象の旧リングと構成線を `scripts/histadmin/geometry-reviews/rsfsr-western-handover.json` に記録した。

境界の資料カードと Atlas の回答には、その日付の輪郭に使った資料のリンクが付く。ヴィクトリア島の海岸線は行政編入以後の時期にだけ載せる。
