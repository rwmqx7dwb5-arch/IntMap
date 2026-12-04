---
title: 1938年と1950年のフィンランドの行政県境を復元する
date: 2026-12-04
newsen: Chronos adds Finland’s 1938 and 1950 provinces, including Lapland and Åland, from historical parish outlines and statistical records.
newsjp: Chronos に、1938年と1950年の、ラップランドとオーランドを含むフィンランドの県境を追加します。
---

[フィンランド言語研究所 Kotus の1938年自治体図](https://paituli.csc.fi/download?data_id=kotus_pitajat_1milj_1938_shape_euref) は、ETRS-TM35FIN、100万分の1で625地物を公開している。配信WFSと提供元のShapefileを全625地物で比較した際の位置差は最大約7 mmで、配信座標の丸めと一致する。この値は資料の歴史的な位置精度を表すものではない。原ファイルを固定し、[『フィンランド統計年鑑 1939』表14](https://otos.stat.fi/items/fcf9d50d-2658-4ba0-b5cf-efdf044107de) で自治体の県所属を照合した。スウェーデン語名とフィンランド語名が同じ輪郭を持つ場合は同じ区分にまとめ、県名を資料の両言語で持つ。

1938年1月にオウル県からラップランド県が分かれた。ピュハヤルヴィの同名三自治体は地図の略号と別当局の資料で、オウル、ウーシマー、ヴィープリの各県に分けた。Pohjaslahti は1938年当時の自治体の名としては表示せず、当時親自治体だった Ruovesi と同じ県に面を収録する。[オウル県分割法](https://www.edilex.fi/smur/19360255)・[ピュハヤルヴィの教区記録](https://www.pyhajarvenseurakunta.fi/info-ja-asiointi/virkatodistukset-ja-sukuselvitykset)・[フィンランド環境行政の資料 p.16](https://www.ymparisto.fi/sites/default/files/documents/Liite%202%20Maisema-%20ja%20kulttuuriymp%C3%A4rist%C3%B6selvitys%2C%20Metsom%C3%A4en%20tuulivoimahanke.pdf#page=16)

オーランドの7つの記名地物では島々を覆えないため、[Pihkala が国土調査局の地図から作った1922年自治体図](https://kunnat.pihkala.info/lahteet) を取得した。[同時代の統計資料](https://www.doria.fi/bitstream/handle/10024/155687/xpolrik_193700_1938_dig.pdf?isAllowed=y&sequence=1#page=20) と照合した16自治体を、資料のライセンスを保持したまま一つの州の輪郭に合成した。[オーランド自治の政府資料](https://valtioneuvosto.fi/en/-/centenary-celebrations-of-the-autonomy-of-the-aland-islands-set-to-begin)

1938年の候補地図では国境、第一級の行政区分、都市名の描画通知が同じ日付に揃い、地図がアイドルになった後で、10県の線と名称を確認した。面積を重み付けした0.25°格子ではフィンランド本土は1.24%（14/1,156）から96.96%（1,123/1,156）。未被覆の33格子の多くはラドガ湖上にある。自治体図が所属を示さない水面や島の輪郭は補わない。1940年以降は戦前の県境と領土をそのまま使えないため、別の根拠で組み立てる。

### 1950年

[公式の『人口動態 1941–1950』表1](https://www.doria.fi/bitstream/handle/10024/69350/vamu1941-1950_txt.pdf?sequence=1#page=6) は、1945年3月1日のヴィープリ県残存部のキュミ県への改称と、1949年1月1日のウーシマー県からの5自治体の移管を区別している。クーサンコスキは1921年にイーッティとヴァルケアラの両方から独立したため、教区図の両県をそのままつなぐと1938年時点で小さな所属違いが生じる。[フィンランド国立公文書館・アールト大学の SAPO](https://dev.hipla.fi/) の実際の自治体ポリゴンでこの部分を分離した。戦後は5自治体をキュミ県に統合した。[コウヴォラ市の自治体史](https://www.kouvola.fi/kouvolankaupunki/kouvola-tietoa/kouvolan-historiaa/)・[1948年の決定第841号](https://www.finlex.fi/fi/lainsaadanto/1948/841)

東の陸上国境は、1940～1947年に確定した条約線を1960年と2018年のフィンランド政府の資料に照らし、国土調査局の10万分の1の配信線で切り出した。ウーシマー県からは[1950年の測量局地図 F3](https://www.nic.funet.fi/index/geodata/mml/yleiskarttarasteri_400k/1863-1972/1940-1972/reunaton/map-39840780_504-400000-f3_yleiskartta_1950_karttalehti_f3_2.tif) に明示された租借地の線に沿って管轄外の土地を除いた。海上の租借境界の全域は復元していない。[国境に関する2018年政府提出法案](https://www.finlex.fi/fi/hallituksen-esitykset/2018/22)・[1947年パリ条約第4条](https://www.finlex.fi/fi/valtiosopimukset/sopimussarja/1947/20)

[概要のクラウド生成](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47393617974) は固定コミット cf45dc20a から戦前・戦後の本土とオーランドを計20件生成した。同じ台帳で測った1950年の面積被覆は0.40%（4/995格子）から99.06%（986/995格子）。候補地図では同じ日付の国境・第一級行政区分・都市名が描画され、ラップランド、キュミ県、ウーシマー県とオーランドを確認した。

ポルッカラで1938年の自治体図と重なる部分の除外量は約347 km²。現代の海を除いた海岸形状に当てた参考値は約352 km²、公式統計の陸地面積は1952年年鑑で380.5 km²である。残差には自治体図に含まれない島や、資料間で定義・形状が異なる海岸が含まれ、租借地の独立した面積レコードは今回収録しない。[測量局の境界史料](https://www.maankaytto.fi/arkisto/mk206/mk206_924_tatila.pdf#page=3)・[フィンランド統計年鑑1952年版](https://otos.stat.fi/items/c62d2f38-4dc5-4a89-b027-19c9d04d193e/full)
