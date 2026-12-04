---
title: 年別地図と日単位の国境をその日の記録で合わせ、琉球・蝦夷地・朝鮮・金門馬祖の帰属を修正
date: 2026-12-04
newsen: Historical maps use the records in force on the selected day and show revised boundaries and labels for Ryukyu, Ezo, Korea, Kinmen and Matsu.
newsjp: 選んだ日に有効な史料で歴史地図を合わせ、琉球・蝦夷地・朝鮮・金門・馬祖の境界と名称を修正しました。
---

## 記録の交代

年別の枚をその表示期間全体で分割し、当日に他の記録が覆う土地を引く。1689 年の OpenHistoricalMap、1886 年の CShapes への交代も同じ処理を通る。条約でそれ以前の主権者がいなかったことが確認できるスヴァールバルは、発効日 1925-08-14 まで統治国の面から外す。いずれかの史料が取得できないときは、読めた史料で描画を続ける。切り替わる日付はクリック・Atlas の地図照会にも届く。

## 東アジアの照合

- **琉球。** 首里を含む環を 1520 年と 1522 年、さらに 1600 年前後で照合すると、頂点が同じ輪郭に「琉球」「Maynila」「徳川幕府」が順に割り当てられていた。沖縄本島の約 2,189 km² は 1521–1688 年を琉球王国に戻す。宮古島の約 432 km² には、宮古島市総合博物館紀要が記す統治権移譲年の 1522 年を使う。1609 年以降も首里の王府が続いた史料を用い、奄美は別の史実に従ってこの裁定の範囲から外す。1689 年からは OpenHistoricalMap に琉球王国の行がある。
- **蝦夷地。** 年別の 1500 年と 1530 年の枚では、札幌を含む同じ北海道の輪郭を「Japan」と「Ainu」が描いていた。根拠が届く 1500 年から次の枚に切り替わる 1516 年まで「Ainu」を用いる。渡島半島南部で Cliopatria が「Warring States Japan」とした輪郭は、その名称を 1500–1547 年に外し、カードに点在した和人の館を記す。松前・上ノ国の拠点や志苔館の陥落を史料で確認し、1550 年前後に定まった連続的な和人地の境界は遡らせない。
- **朝鮮。** 1953-07-27 の休戦協定までは、1945 年の一般命令第 1 号が述べる北緯 38 度線を使う。休戦日に軍事境界線へ切り替わる。受領地の輪郭は同記録の地形から復元する。戦争レイヤーでは開戦日と 1950-10-01 の越境時に北緯 38 度を参照線として描き、1951-11-27 の接触線で国境をまたぐ軍の支配域を描く。開城と華川について、休戦前は国境と支配が異なり、休戦日に国境が切り替わることを確認した。
- **金門・馬祖。** 大金門は CShapes の輪郭を保持する。小金門（約 19.4 km²）、大膽・二膽（計約 1.17 km²）、馬祖（約 29.8 km²）の島を、台湾内政部国土測繪中心の 2020 年版 `COUNTY_MOI_1090820` の輪郭から得る。現在の県域を歴史の行政域として転記せず、各島の史料に合わせる。1937 年以前、戦時、戦後を含む 8 日付・9 地点で片方の行だけが覆うことを確認。1949-12-08 は CShapes の行を接続する日で、戦時の占領と行政の帰属はカードの注記で区別する。

## 生成

後期 OpenHistoricalMap の取得後、Windows で別の読み手が待ち行列の観測キャッシュ `host.json` を開いている間に置換が `EPERM` で失敗し、生成が止まった。共有キャッシュへの書き込みが競合しても、取得に成功したばかりの測定値を使って同じメモリ枠を判定する。取得済みの 641 関係はキャッシュから再利用した。

最初の処理スレッドは親プロセスがすでに確保した枠を使えるようにした。実際の空きメモリと並行作業の予約は引き続き判定し、初回の稼働に必要な分を二重に確保しない。

後期 OpenHistoricalMap は公開済みの641関係・302行を保持した。1886–1923年の CShapes 449行の日時と政体が同一で、443行の形は同一だった。残る中国6行は金門・馬祖周辺の186輪郭の追加だけで、既存の後期 OpenHistoricalMap の輪郭と外接矩形で交差する候補は0。CShapes の参照ハッシュを更新し、同じ境界を使えると確認した。

既存の Developer build は、チェックアウトに記録した後期 OpenHistoricalMap を入力に、Cliopatria、年別の枚、海岸補完を生成・検査する。受け取る差分は同じコミットと入力のハッシュを照合して取り込む。実行時間が59分近くに達した政体データの生成だけに90分の実行枠を使う。

## 出典

- [米陸軍戦史の朝鮮戦争第4期](https://history.army.mil/portals/143/Images/Publications/catalog/19-4.pdf)、[1951-11-27 の休戦交渉記録](https://history.state.gov/historicaldocuments/frus1951v07p1/d746)、[朝鮮休戦協定](https://www.archives.gov/milestone-documents/armistice-agreement-restoration-south-korean-state)

- [沖縄県公文書館](https://www.archives.pref.okinawa.jp/event_information/past_exhibitions/10811)、[宮古島市総合博物館紀要](https://www.city.miyakojima.lg.jp/soshiki/kyouiku/syougaigakusyu/hakubutsukan/files/kiyou14-02.pdf)
- [リチャード・エドモンズ「和人地・蝦夷地の境界とその変遷」](https://doi.org/10.4200/jjhg1948.33.193)、[函館市「史跡志苔館跡」](https://www.city.hakodate.hokkaido.jp/docs/2018032900043/)
- [金門県志](https://cabkc.kinmen.gov.tw/uploads/files/202304/4afadd7b-a30a-4270-9ebc-63fab7403a88.pdf)、[台湾内政部国土測繪中心の県市界線](https://data.gov.tw/en/datasets/7442)、[台湾の政府開放資料利用許諾 1.0](https://data.gov.tw/en/license)
