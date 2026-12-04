---
title: チェコスロヴァキアのスロバキア側の歴史州境とブラチスラヴァを復元する
date: 2026-12-05
newsen: Chronos adds the historical regions of Slovakia within Czechoslovakia and the first extent of independent Bratislava.
newsjp: Chronos にチェコスロヴァキアのスロバキア側の州境を追加し、独立当初の行政市ブラチスラヴァを表示します。
---

[スロバキア環境庁の国土アトラス](https://data.sazp.sk/atlas-krajiny-slovenskej-republiky/ogc-open-web-services-w3s) の公開 GIS を固定し、州・地区と都市を名簿ごとに照合した。1949年2月1日は第280/1948号法とスロバキア国民議会法第14/1949号で旧地区を州境に適合させた日。6州の区割りは [1949年2月1日現在の原図](https://chartae-antiquae.cz/cs/maps/38230) でも照合した。地図画像は国立技術博物館所蔵のもので、東端の位置合わせにずれがあるため、原図では線の関係と所属を確認し、配信座標には環境庁のGISを使った。[スロバキア国立公文書館](https://www.minv.sk/swift_data/source/verejna_sprava/sanr/nz/inventare_opisy/8610_Inventar.pdf#page=5)

1960年の州境は [当時の34地区](https://arc.sazp.sk/arcgis/rest/services/atlassr/atlassr_02/MapServer/87) を、[州レイヤー](https://arc.sazp.sk/arcgis/rest/services/atlassr/atlassr_02/MapServer/89) と照合して13・12・9地区ごとに結合した。どの地区も対応する州と面積の99.7%以上が重なる。1968年3月9日にブラチスラヴァが独立した。旧市域は1960年の同じ地区測量から取り出し、後の13市区の結合と比較した。旧市域は約187.46 km²、両図の差分面積は0.52 km²。1969年7月に州が廃止され、1971年1月に復活する間も、ブラチスラヴァの独立行政市としての地位は続いた。[1968年3月の官報](https://static.slov-lex.sk/pdf/SK/ZZ/1960/36/ZZ_1960_36_19680309.pdf#page=1)・[第71/1969号法](https://www.psp.cz/sqw/sbirka.sqw?cz=71&r=1969)・[第130/1970号法](https://www.slov-lex.sk/ezbierky/pravne-predpisy/SK/ZZ/1970/130/19710101)

1971年の市域拡張の適用日は、法令の公布日や一部の本文の施行日と区別した。第63/1971号法の領域部分は国民委員会の総選挙の日に適用される。11月26日に選挙が始まり、周囲の7自治体を編入した。環境庁の後年の5地区から市の外周を合成し、同じ市域の合計面積を市の資料と確認した。西部州の中に同じ面を重ねず、市域をその州から切り出した。[公布法](https://www.slov-lex.sk/ezbierky-fe/pravne-predpisy/SK/ZZ/1971/63/19710801.html)・[法令の完全版の施行注記](https://www.slov-lex.sk/ezbierky-fe/pravne-predpisy/SK/ZZ/1986/41/)・[選挙区の官報](https://www.slov-lex.sk/ezbierky-fe/pravne-predpisy/SK/ZZ/1971/97/)・[市の年次報告](https://cdn-api.bratislava.sk/strapi-homepage/upload/Hlavne_mesto_BA_konsolidovana_UZ_2022_Edit_8db644c8b1.pdf#page=5)

第80/1972号はホコヴツェ・スラティナから58.4824 haをドゥディンツェに移し、第42/1986号法令はノヴァー・ドゥブニツァに10.9784 haを移した。いずれも州をまたぐ。歴史地区と現行の地籍図の差から法定面積と一致する地片を確定できていないため、西部州・中部州は1972年10月31日の変更前までとした。東部州は後年もアトラスに独立して記録されている。[1972年の法令](https://www.slov-lex.sk/ezbierky/pravne-predpisy/SK/ZZ/1972/80/19721031)・[1986年の法令](https://www.slov-lex.sk/ezbierky/pravne-predpisy/SK/ZZ/1986/42/19860614)

最初の[固定版クラウド生成](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47418773007)では1949年と1950年の全チェコスロヴァキアが61.13%（159/258格子）から100%（258/258格子）、1960年・1961年が0%から38.87%（99/258格子）、1968年は0%から27.78%（71/258格子）になった。1969年1月1日からは連邦を構成するチェコ・スロバキアの2共和国が第1級になる。州とブラチスラヴァの形状は1968年末までを第1級とし、同じ期間に上位の共和国と照合して欠落することを防いだ。独立行政市の拡張と州の復活後は共和国の下位に当たる。[連邦化の憲法第143/1968号](https://www.slov-lex.sk/ezbierky/pravne-predpisy/SK/ZZ/1968/143/)

連邦化の施行日で第1級の期間を区切った[固定版の再生成](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47422194272)では、1968年もチェコスロヴァキア全土の38.87%（99/258格子）を覆う。3月の独立後のブラチスラヴァと、同市を除いた西部州の両方が期間に応じて現れる。1949年・1950年は100%、1969年以降は連邦を構成する2共和国で100%。
