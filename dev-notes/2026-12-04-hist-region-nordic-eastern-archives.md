---
title: スウェーデンの歴史県境を国立公文書館の年次記録で補う
date: 2026-12-04
newsen: Chronos shows Sweden’s county boundaries and separately administered Stockholm for 1811–1973 using annual records from the Swedish National Archives.
newsjp: Chronos に、1811〜1973年のスウェーデンの県境と、県から独立していた時期のストックホルム市を追加します。
---

公開版の Chronos を 1938 年、1950 年、1975 年に動かし、国境・第1級区分・都市名の描画通知が同じ日付に揃った後に MapLibre の `idle` で画面を採取した。1938 年の画面にはストックホルム周辺のいくつかの旧郡だけが見え、1950 年はスウェーデンに県名が表示されなかった。面積で重み付けした本土の被覆は 1938・1950 年の両方で 1.41%。1975 年の既存調書は 99.37%。

## 史料と境界の確認

- [Riksarkivet の歴史 GIS、histmaps の固定版](https://github.com/junkka/histmaps/blob/1f8878ccf8ac6b2179568267a80ad1d4232fbfb8/man/geom_sp.Rd) の県ポリゴンと県メタデータは形状 ID・出典コードで 101 対 101。単位ごとの日付は形状側の年を使い、終了年を含む。1938・1950 年はいずれも独立したストックホルム市を含む 25 区分。1974 年の SCB ベースの調書が始まる直前までの候補は 78 行。
- フレドリクスハムン条約でフィンランドがロシアへ移った 1809 年と Norrbotten が 5 月21日に成立した 1810 年は、年単位の形状では年の途中の切替を表せない。両方の変更後の全暦年として 1811 年から使う。[Riksarkivet の Norrbotten 県庁文書の解説](https://nuohtti.com/Collection/riksarkivet.SE%252FHLA%252F1030008?lng=en-gb)
- 現代名を付けた上流の Skåne、Västra Götaland、Dalarna は、対象期間の Malmöhus län、Göteborgs och Bohus län、Kopparbergs län として表示する。ストックホルム市と県は 1968 年に統合された。[SCB の人口登録資料 p.79](https://www.scb.se/contentassets/9299bfcd87ba4c828a8d46b4db49d67a/be0101_do_2002.pdf#page=79)・[SCB LISA p.468](https://www.scb.se/contentassets/0521204f13e649299dec73f091e691e0/lisa-bakgrundsfakta-1990-2017.pdf#page=468)
- 1969 年の Kalmar は上流に二つの版があった。旧境界を選ぶと隣の Kronoberg が同年に手放した約 476.53 km² がどの県にも属さなくなる。Algutsboda の Emmaboda への移管が施行された 1969 年1月1日から新版を使う。[SCB 自治体編制史 p.24](https://www.scb.se/contentassets/b58021618f7942c0b88c32eed6c5a49e/ov9999_1952i86_br_x22op8605.pdf#page=24)・[国会議事録 1968:44](https://www.riksdagen.se/sv/dokument-och-lagar/dokument/protokoll/nr-44-andra-kammaren-1968_et9p44/html/)

## 北欧・東欧の候補

- ポーランドの面積被覆は 1931 年の 100% に対し、1938 年は 61.67%、1950 年は 15.40%。[Atlas Fontium / IAPN の 1931 年の公刊形状](https://data.atlasfontium.pl/layers/datafontium_data%3Ageonode%3Awojewodztwa1) は 17 区分が得られたが、同年の公開地図は既に県を描く。1921 年の版に含まれる Vilnius 周辺と上シレジアは、ポーランド統計局が当時の調査の対象外だったと記す。1931 年版の輪郭は [1938 年の県境変更](https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU19380220199) を越えて使えない。[Census Mosaic のポーランド GIS](https://mosaic.ipums.org/historical-gis-datafiles) は非営利の科学利用と登録を条件とする。
- フィンランドの面積被覆は 1938 年に 1.16%、1950 年に 0.30%。[WarSampo](https://seco.cs.aalto.fi/projects/sotasampo/en/) の戦時自治体ポリゴンと県所属を照合した。候補では 488 自治体に形状があり、県の単純合成は 102.4 km² に及ぶ県同士の重複や、Helsinki 周辺などの欠けを残す。ソ連側の自治体が同居するため、条約前後を分けて検証する必要がある。
- ノルウェー本土の面積被覆は 1938 年・1950 年とも 0%。[Thenmap の県レイヤー](https://api.thenmap.net/doc/v2/) は 1919 年からと案内されているが、1950 年と 1972 年の GeoJSON は同一で、1972 年に Hordaland へ入った Bergen を独立県として持たない。[SSB の歴史的な県編制](https://www.ssb.no/klass/klassifikasjoner/104/korrespondanser/2074)
