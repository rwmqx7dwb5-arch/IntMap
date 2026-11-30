---
title: Atlasで駅・公表線を照合し、異なる時刻表をまたいで乗り換える
date: 2026-11-30
newsen: Atlas can find a publisher's timetable from the requested stations and transit mode. Connected operator schedules can be planned together, and service-date lookups use a small index.
newsjp: Atlasが駅と交通手段から公表時刻表を探し、接続する事業者間の乗換を検索します。収録日の確認は軽量な索引で行います。
---

添付3件の公共交通・経路・交通データのメモリ保持を扱った。

- Eurostar 11/30の公表ZIPで、旧処理は Paris-Nord の代表点が東へ約0.73 mずれると駅を特定できなかった。代表点を駅の範囲と分け、駅名・別名・事業者・交通手段と照合した。約0.73 m、7.3 m、SNCFの約86 m異なる代表点でも15便、線形 `5815` の1,004頂点を得た。Paris Est の位置と順方向便の逆順指定を拒否した。Trenitalia France の同日版では別位置の両駅を照合し、Lyon Part-Dieu→Paris Gare de Lyonは11便、逆は10便、形状は0。Lyon Perracheの位置を拒否した。
- Paris→Amsterdam で事業者名なしの候補23件のうち Eurostar は3位から1位。資料IDで公表メタデータを結び、交通手段・日付と商用利用条件を引き継いだ。Strasbourg→Kehl のトラムでは CTS が36件中1位。時刻表の経路が一部しか描けない場合は、未確認の各乗車区間に公表元、運行日、停留所・路線・便・形状IDを付ける。
- 区間の運行日を持たない既存形式の旅程でも、依頼に暦日が指定されていればその日付を形状取得に引き継ぐ。区間の公表運行日がある場合はそちらを使う。
- ZOU !の公表鉄道を通常更新に加え、Monacoのバス用バンドルも公表形状付きに更新した。11/30のNice-Ville 07:34発→Monaco-Monte-Carlo 07:57着から、推定210 mの徒歩でバス08:02発→Monaco-Ville Le Rocher 08:09着。08:25の到着期限では08:18発のバスを選んだ。旅程では各公表線274・41頂点、事業者と便IDを保持。鉄道限定では同じ目的地への旅程を返さなかった。CTS＋Fluoの別の公式原本でも、Kehl→Handschuheimの出発指定と到着指定で131 mの徒歩を経る乗換を確認した。
- 越境の代表位置は公表線と国の輪郭から計算し、停留所しかない区間では国を挟む観測位置の範囲を返す。13地域の収録日照会のChromium測定では、取得が時刻表13件から索引1件へ、GC後のJSヒープが64.94 MiBから0.86 MiBへ変わった。実データの到達圏を6地域で計算し、使用済み時刻表が退避され、ページ離脱後にJSヒープが12.65 MiBから1.27 MiBへ下がることを確認した。新しい索引は配布バンドルの窓を写す内部メタデータで、原本の来歴・実測件数は個々の時刻表が持つ。

公表資料は [Eurostar](https://transport.data.gouv.fr/resources/82199)、[Trenitalia France](https://transport.data.gouv.fr/resources/81653)、[ZOU !](https://transport.data.gouv.fr/resources/83990)、[Monaco](https://transport.data.gouv.fr/resources/83756)、[CTS](https://transport.data.gouv.fr/resources/79220)、[Fluo](https://transport.data.gouv.fr/resources/83635)。

## 配信サイズ

駅の照合と選択を行う GTFS 取り込み（16.6 → 19.4 kB）と、別フィードの探索・形状の引継ぎ・重みによる保持を行う交通プランナー（41.1 → 49.6 kB）は、必要になったときに読む。公表時刻表と版付き形状も別の配布ファイルに置いた。配信ビルドの実測値からこの2チャンクの天井を更新し、最新の main を含めた合計サイズも基準内に収まった。

公表時刻表と公開カタログの利用条件・データの取扱いを英語と日本語で示すため、遅延取得する規約・プライバシー文書のチャンクは 101.1 → 103.5 kB となった。

CI の配信物では `dist.total` と `dist.data` が基準を超えた。配信時のファイル選択規則を適用して、今回実際に出荷する時刻表・形状・カタログなどの Git オブジェクト差分を計算した。両項目の天井に増分の 2,733,379 バイトを加えた。
