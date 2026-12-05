---
title: 史料に基づき欧州4か国の歴史行政区分を補う
date: 2026-12-04
perf-growth: dist.total, dist.data
newsen: Chronos adds historical boundaries for Sweden, Switzerland and Romania, and restores three Polish voivodeships up to their April 1939 reorganization.
newsjp: Chronos にスウェーデン、スイス、ルーマニアの歴史行政区分を追加し、ポーランドの3県を1939年4月の改編まで表示します。
---

公開版の Chronos を 1938 年、1950 年、1975 年に動かし、国境・第1級区分・都市名の描画通知が同じ日付に揃った後に MapLibre の `idle` で画面を採取した。1938 年の画面にはストックホルム周辺のいくつかの旧郡だけが見え、1950 年はスウェーデンに県名が表示されなかった。面積で重み付けした本土の被覆は 1938・1950 年の両方で 1.41%。1975 年の既存調書は 99.37%。

## 史料と境界の確認

- [Riksarkivet の歴史 GIS、histmaps の固定版](https://github.com/junkka/histmaps/blob/1f8878ccf8ac6b2179568267a80ad1d4232fbfb8/man/geom_sp.Rd) の県ポリゴンと県メタデータは形状 ID・出典コードで 101 対 101。単位ごとの日付は形状側の年を使い、終了年を含む。1938・1950 年はいずれも独立したストックホルム市を含む 25 区分。1974 年の SCB ベースの調書が始まる直前までの候補は 78 行。
- フレドリクスハムン条約でフィンランドがロシアへ移った 1809 年と Norrbotten が 5 月21日に成立した 1810 年は、年単位の形状では年の途中の切替を表せない。両方の変更後の全暦年として 1811 年から使う。[Riksarkivet の Norrbotten 県庁文書の解説](https://nuohtti.com/Collection/riksarkivet.SE%252FHLA%252F1030008?lng=en-gb)
- 現代名を付けた上流の Skåne、Västra Götaland、Dalarna は、対象期間の Malmöhus län、Göteborgs och Bohus län、Kopparbergs län として表示する。ストックホルム市と県は 1968 年に統合された。[SCB の人口登録資料 p.79](https://www.scb.se/contentassets/9299bfcd87ba4c828a8d46b4db49d67a/be0101_do_2002.pdf#page=79)・[SCB LISA p.468](https://www.scb.se/contentassets/0521204f13e649299dec73f091e691e0/lisa-bakgrundsfakta-1990-2017.pdf#page=468)
- 1969 年の Kalmar は上流に二つの版があった。旧境界を選ぶと隣の Kronoberg が同年に手放した約 476.53 km² がどの県にも属さなくなる。Algutsboda の Emmaboda への移管が施行された 1969 年1月1日から新版を使う。[SCB 自治体編制史 p.24](https://www.scb.se/contentassets/b58021618f7942c0b88c32eed6c5a49e/ov9999_1952i86_br_x22op8605.pdf#page=24)・[国会議事録 1968:44](https://www.riksdagen.se/sv/dokument-och-lagar/dokument/protokoll/nr-44-andra-kammaren-1968_et9p44/html/)

## 候補資産での面積比較

0.25° の台帳格子を緯度で重み付けした。本土側のスウェーデンは 1938 年と 1950 年に 1.41% から 98.04%、1973 年に 1.41% から 97.96% へ上がる。1974 年と 1975 年は既存調書の 99.37%。ストックホルム周辺では OpenHistoricalMap の行政レベル4の旧郡が先に扱われるため、県の候補の一部は現行の優先順で譲っている。

ポーランドの 1938 年は訂正候補を台帳に適用すると 61.67% から 84.87% へ上がる。1939 年6月は3県の輪郭が変わったあとに当たり、今回確認した旧輪郭で延長する範囲から外した。1950 年の被覆は別の戦後の区画に依存する。

配信中のアプリに候補の束を読み込ませ、国境・第1級区分・都市名の描画通知が指定日と一致し、MapLibre が `idle` を返した後の画面を確認した。スウェーデンでは1938・1950年に Jämtlands län、Kopparbergs län、Västerbottens län などの県境と名称が現れ、1975年には既存調書の表示を確認した。1938年のポーランドではビャウィストク、キェルツェ、ルブリンの県境・名称が現れた。試験では候補の概要束を読むよう切り替えたため、通常の配信経路の確認は公開後に行う。

## 北欧・東欧の候補

- ポーランドの面積被覆は 1931 年の 100% に対し、1938 年は 61.67%、1950 年は 15.40%。[Atlas Fontium / IAPN の 1931 年の公刊形状](https://data.atlasfontium.pl/layers/datafontium_data%3Ageonode%3Awojewodztwa1) は 17 区分が得られたが、同年の公開地図は既に県を描く。1921 年の版に含まれる Vilnius 周辺と上シレジアは、ポーランド統計局が当時の調査の対象外だったと記す。1931 年版の輪郭は [1938 年の県境変更法](https://eli.gov.pl/api/acts/DU/1938/240/text.html) を越えて使えない。[Census Mosaic のポーランド GIS](https://mosaic.ipums.org/historical-gis-datafiles) は非営利の科学利用と登録を条件とする。
- ポーランドの1938年6月15日の公開地図と OpenHistoricalMap の記録を照合すると、ビャウィストク、キェルツェ、ルブリンは1938年4月1日に終了扱いだった。[1937年法](https://eli.gov.pl/api/acts/DU/1937/350/text.html) に列挙される同日の改編対象は別の4県であり、3県の境界変更を定めた [1938年法](https://eli.gov.pl/api/acts/DU/1938/240/text.html) は1939年4月1日に施行された。既収録の輪郭と IAPN の1931年図の面積 IoU は順に92.55%、95.12%、97.39%。既収録の輪郭を維持して審査済み日付を訂正する。46枚のズーム6〜8のタイルで、1938年6月時点に第1級の線が足りない構成線を県ごとに15本、15本、16本確認し、同じ終了日を持つものを訂正の対象にした。
- フィンランドの面積被覆は 1938 年に 1.16%、1950 年に 0.30%。[WarSampo](https://seco.cs.aalto.fi/projects/sotasampo/en/) の戦時自治体ポリゴンと県所属を照合した。候補では 488 自治体に形状があり、県の単純合成は 102.4 km² に及ぶ県同士の重複や、Helsinki 周辺などの欠けを残す。ソ連側の自治体が同居するため、条約前後を分けて検証する必要がある。
- [FinnONTO/SAPO の自治体形状](https://ropengov.github.io/sorvi/reference/polygons1909_2009.html) は sorvi の自治体台帳に URI で結合すると、1938年は596行中471行、1950年は536行中471行で形状が得られた。刊行された [1939年の統計年鑑](https://otos.stat.fi/bitstreams/b580db7b-372f-414b-9014-855673ee846f/download) で自治体所属を確認できる。[1938〜1940年の県地図](https://commons.wikimedia.org/wiki/File:Provinces_of_Finland_1938_-_1940.svg) は県の配置を補助的に確認できたが、10都市で地理座標に合わせた際の1点除外検証は平均5.87 km、最大15.66 kmずれた。精密な県境としては採らない。戦後の版には1955年の区割り変更と1956年の Porkkala 返還が描かれるので、1950年の形状には使わない。[フィンランド政府の Porkkala 返還記録](https://valtioneuvosto.fi/-/paaministeri-vanhanen-porkkalan-palautuksen-50-vuotisjuhlassa)
- ノルウェー本土の面積被覆は 1938 年・1950 年とも 0%。[Thenmap の県レイヤー](https://api.thenmap.net/doc/v2/) は 1919 年からと案内されているが、1950 年と 1972 年の GeoJSON は同一で、1972 年に Hordaland へ入った Bergen を独立県として持たない。[SSB の歴史的な県編制](https://www.ssb.no/klass/klassifikasjoner/104/korrespondanser/2074)
- 続いて統計局が記録した県境移管を読み、Sogn og Fjordane、Nord-Trøndelag、Østfold、Møre og Romsdal、Finnmark の5県は既存調書の形状で1938・1950年を表せることを確認した。両年の本土の候補被覆は0%から31.68%。指定日の描画通知と `idle` を待ち、両年に5県の線と名前を確認した。Bergen の独立、1948年の Aker 編入、1960年代の県を越える移管がある県にはこの方法を使っていない。[統計局の県境変更表 pp. 93–97](https://www.regjeringen.no/globalassets/upload/KRD/Vedlegg/KOMM/Kommunesammenslutning/Inndelingsoversikt.pdf#page=94)

## 中欧・南東欧

- [RoHGIS の原データ](https://rohgis.ro/judete_plasi_1930/) の71県を Stereo70 から WGS84 に再投影し、29 December 1930 の国勢調査の行政所属を確認した。1930年の候補は0.53%から100%（3から550格子）に達し、日付指定後の地図で Cluj、Iași、Orhei、Cernăuți などの県境と県名を確認した。1931年にはこの版の県境は表示されない。1934年の境界変更、1938年8月の ținuturi 設置、1940年の領土変更を越えて1930年の県境を延ばさない。[原典の地図と変更経緯](https://www.geo-spatial.org/vechi/download/romania-limitele-administrative-ale-jude-elor-interbelice-1930)
- スイスは連邦統計局の1850年の25州を対象とし、G1の自治体ポリゴン時系列を州ごとに合成して州境に変化があった日を特定した。1850年の初期状態と1863・1874・1875・1882・1891・1951年の7状態を、精緻なG0の州ポリゴンで再取得した。1951年の Uri と Schwyz の境界交換は詳細版で約0.330 km²。小さな未居住飛び地など連邦統計局自身が省略した箇所がある。[詳細G0の公刊資料](https://statistik.admin.ch/en/asset/33807929)・[自治体の変更時系列](https://statistik.admin.ch/en/asset/36435716)

同じ被覆計器でクラウド生成済みのスイスの州境を測ると、1850年は42.31%から100%（32から76格子）、1938年・1950年は41.53%から100%（31から75格子）になった。既存調書が描く1960年・1975年は100%。1870–1940年のフランス県境とジュネーヴが国境沿いで合計約4.01 km²重なる。別の主権国の調査は、その地域の行政区分の有無を判定する際に代用しない。所属を確定できない OpenHistoricalMap は引き続き形状で照合する。

[固定版からのクラウド生成](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47362357641) はスウェーデン80行、スイス75行、ルーマニア71行を追加した。既存の公開済み調査面は保持した。詳しい縮尺の断片は出典の座標で生成する。公開済み索引の幾何指紋で位置が変わった既存行を対応づけ、新しく加わる出典の細密線だけを生成する。

[先行資料を含むクラウド生成](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47368849829) で、先行する34調査行の輪郭・有効期間・出典を含む482行に水際、由来、主張の束と検証用台帳を同期した。新しい概形索引と細密索引は同じ482行に対応し、公開した細密資産には771,490点がある。

## 西欧・中欧の次の候補

- [アイルランド中央統計局の1926年国勢調査GIS](https://www.arcgis.com/home/item.html?id=1cee7c92caf44a12a6883ef3c0dd87b1) と [同じ調査の都市・農村区](https://www.arcgis.com/home/item.html?id=ed605b0a276b4edd9bbeda5004312c93) から27行政県と4行政市を得た。候補の被覆は1926年99.28%、1938年98.58%、1950年92.17%、1975年79.25%。各年の従前の被覆は0%。ダブリン、ウォーターフォード、リムリック、コーク、ミースとラウスの移管を文献で区切り、他の県の連続性は国勢調査で1979年まで照合した。公開前の候補。
- [カレル大学UrRlabの1950年のチェコ側の州GIS](https://www.arcgis.com/home/item.html?id=df32702b981b4521ac3b1f481190525f) で13州の境界と名称を描画完了後に確認した。候補は1950年のチェコスロヴァキアの面積被覆0%から61.13%（159/258格子）。州の境界編制と法令は1950年のチェコ側を裏づける。スロヴァキア側は別の公刊原典が必要。公開前の候補。
- [HISSTATの第一次世界大戦期のベルギー9州図](https://www.ldf.fi/dataset/ww1lod/) は全州が既存の記録に譲り、被覆100%を維持した。ポーランドの戦後4期の地理データベースの存在を確認したが、[研究発表](https://kartografia.pwr.edu.pl/wp-content/uploads/2024/06/Spallek-Nowakowski-Historycznogeograficzna-baza-danych-dawnych-podzialow-administracyjnych.pdf#page=21) からは公開ベクターを取得できなかった。

CI のビルド実測では共有成果物を含む配信ファイルは直前の main より約 11 MB 増えた。増加分は主に、出典の詳細な地方区分の座標と歴史タイルの配信データで、対象年代・地域を表示したときに読み込む。スマートフォンの起動処理は 334.6 kB と 3 リクエストだった。


## 配信用資産の再統合

南・東南アジアと世界の陸域台帳が更新された公開版 `48fe2708ff396ca80deaa81420b7320bdcc22940` を取り込み、同じ入力の版から共有図形・出典・日付・被覆台帳を [GitHub Actions](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47499444821) で再生成した。生成元コミット、入力マニフェスト、依存関係のロックファイルとパッチの SHA-256 を確認した。水際の境界索引には22束の147,758リングがある。

詳細境界は、欧州の729行が参照する733断片の全部を照合した上で当該索引を更新した。共有の索引と他の詳細境界9,370ファイルを入力の公開版とバイト単位で照合した。南・東南アジア、東アジア、別ライセンスの調査の個別索引も一致した。
