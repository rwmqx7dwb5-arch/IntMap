---
title: 同じ OHM 行政区分線を同梱とタイルで揃える
date: 2026-12-05
newsen: Chronos aligns a bundled subdivision line with the live tiles where both use the same dated OpenHistoricalMap member way.
newsjp: Chronos では、同梱と配信タイルが同じ当日有効の OHM 構成辺を使う区間を同じ座標で描きます。
---

ウラル州とシベリア地方の同梱輪郭には、展開した OpenHistoricalMap 関係の構成線を収録している。配信タイルは同じ元の線を縮尺に合わせて量子化するため、両方が見える区間でずれが出る。z7 の13タイルを確認し、1926年12月17日のウラル州は同じ期間の11 way・約1,336 kmで位置差中央値21.8 m、6月29日のシベリア地方は同じ期間の10 way・約1,239 kmで23.4 mだった。6月30日以降のシベリア地方は同じ期間のタイル線が見つからず、12月17日に隣接区分が同じ構成辺を共有する25 way・約2,355 kmでは23.1 mだった。

原本の全296構成辺の頂点列が同梱リングのどこにあるかを照合した。描画では、当日有効な同階層の同一 way で、元の構成辺と照合できる表示中の区間だけ座標を揃える。配信タイルの境で余分な帯を持ち込まないよう、タイル断片を境界で切ってから照合する。同梱レイヤー、配信タイルレイヤー、出典が持つ区域の形と日付はそれぞれ保持する。 [OpenHistoricalMap](https://www.openhistoricalmap.org/copyright)
