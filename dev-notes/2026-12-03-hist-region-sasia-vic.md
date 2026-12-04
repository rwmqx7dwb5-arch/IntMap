---
title: 植民地期 Victoria の37郡を、官報の日付と地籍の輪郭から復元する
date: 2026-12-03
---

〈依頼〉`hist-region-sasia` の 2 本目。植民地期オーストラリアの第 1 層（郡）のうち Victoria（NSW と Tasmania は前の PR）。
利用者の方針（2026-12-03）: 「完全な典拠が無い」を後回しの理由にせず、別の典拠を探して今回の範囲で埋める。ライセンス不明は使う。

## 1. 典拠を探した結果
- DataVic と Vicmap Admin（REST）に**郡の層は無い**。Vicmap Admin の parish 参照表（table 26）にも郡の列は無い。
  - parish→郡の参照表（Vicmap Reference）は datashare の注文フォームからしか取れず、メールアドレスの入力が要る。外部への送信なので使っていない。
  - 同じ組織の Vicnames（parish は点だけ）と「YJC_parishes_by_date」（parish の官報日）にも郡は無い。
- OpenStreetMap と OpenHistoricalMap に、Victoria の county の relation は無かった（2026-12-03、Overpass）。
- メルボルン大学に関連する ArcGIS Online アカウント `athomas3_UOM` が2024年1月10日に「Counties of Victoria」を公開した。
  [アイテムのメタデータ](https://www.arcgis.com/sharing/rest/content/items/7fa4ac730d1746c4bc45ea5741ec891a?f=pjson) [郡37の多角形](https://services6.arcgis.com/wNUCgbZ3TmLukLnT/arcgis/rest/services/Counties_of_Victoria_WFL1/FeatureServer/0)
  - 測量時期・作成方法・ライセンスの記載は無い。ライセンスは `unknown` と記録する。
  - 郡の線は 102 の parish を横切る。parish の和集合ではなく、郡境そのものを描いた層である。

## 2. 検証——層から来ない読み方と照合した
作り方が書かれていない層なので、層と独立な読み方で所属を確かめた（`scripts/histrecon/sasia-oceania/vic/`、結果は `vic-parish-county.json`）。
1. 37 郡の記事が挙げる parish を Vicmap の parish 名に結び（綴りの差は Levenshtein 2 以内で一意のものだけ）、
   1876 年の地図に基づく Commons の郡の地図を州の外周に合わせて（IoU 0.947）各 parish の内部の標本点を数えた。
   一覧と地図が一致する parish、または一方だけが決め地図で 90% 以上が 1 郡に落ちる parish を「所属が決まる」とした（1,787）。
2. 各 parish の面積の最大の部分が層のどの郡に入るかを、その所属と比べた（`check`）。
   - **1,787 のうち 1,777（99.4%）が一致。** 不一致 10 件は面積の 52〜75% だけが 1 郡に入る境界上の parish が大半で、Fumina North（地図だけで決めた）と Poowong（0.94）が残る。
   - 層の外周と Vicmap の parish の和集合は IoU 0.99987、郡どうしの重なりは無い。この比較は郡の識別を確かめるもので、各時点の官報に記された線との一致は測っていない。
   - 一覧と地図が食い違って外していた 217 parish では、層は 192 件で一覧の側に立った。食い違いの多くは Commons の地図の側の誤りだった（Gippsland で系統的）。

## 3. 調書（`AUS-vic-counties-1849.json`、生成器は `vic-counties.mjs`）
- 1849年1月10日付の官報で13郡の布告と、既存の Bourke・Grant・Normanby の地名・境界への言及を確認した。調書の初日から16郡を描く。既存3郡の成立日は確定せず、1853年6月22日に公表された詳細な境界記載の前後を分ける。 [1849年の官報](https://gazette.slv.vic.gov.au/images/1849/P/general/2.pdf#page=7) [1853年の官報](https://gazette.slv.vic.gov.au/images/1853/V/general/35.pdf#page=44)
- Bendigo は1869年7月9日、Gladstone は1870年1月14日、残る19郡は1871年2月24日の官報掲載日から描く。1871年の布告は2月20日署名で、従来1月1日から描いていた10郡も2月24日からになる。37郡を連邦成立日の1901年1月1日より前まで描く。 [1869年の官報](https://gazette.slv.vic.gov.au/images/1869/V/general/33.pdf#page=14) [1870年の官報](https://gazette.slv.vic.gov.au/images/1870/V/general/2.pdf#page=2) [1871年の官報](https://gazette.slv.vic.gov.au/images/1871/V/general/15.pdf#page=1)
- 境界改定は1870年3月18日（Bendigo・Talbot）、1871年2月24日（Bendigo）、1873年8月29日（Heytesbury・Polwarth）、1881年2月25日（Buln Buln・Grenville・Heytesbury・Mornington・Polwarth）、1894年10月5日（Buln Buln・Mornington）で期間を切る。官報に記された線と配布輪郭を比較できていない区間は概略と明示し、郡ごとに該当する官報を引用する。 [1870年の官報](https://gazette.slv.vic.gov.au/images/1870/V/general/18.pdf#page=4) [1873年の官報](https://gazette.slv.vic.gov.au/images/1873/V/general/64.pdf#page=2) [1881年の官報](https://gazette.slv.vic.gov.au/images/1881/V/general/17.pdf#page=22) [1894年の官報](https://gazette.slv.vic.gov.au/images/1894/V/general/128.pdf#page=27)
- 布告前の土地は、それぞれの郡が置かれる前の別区分として調書に残した。前の行政区分は1901年国勢調査の沿革に記録がある。 [1901年国勢調査](https://hccda.ada.edu.au/Collated_Census_Tables/VIC-1901-census.html)
- 部品は `au-cadastre` の VIC の層。1 回の上限を超える層に備えて、ページ単位の読み込み（`page`）は残した。
  キャッシュも固定した SHA-256 に照らすようにした（再固定中に書いたキャッシュを、後から黙って受け入れない）。
- 出典は `js/reference-data.js` の 1 行（提供元・URL・取得日・ライセンス記載なし）と、組み立て器の upstream 1 件。申し立てがあれば、この層の行だけを外せる。

## 4. 消したもの
- Vicmap Admin の parish を部品にする版（郡を parish の和集合にし、線を `approximate` と注記し、217 parish を外していた）は、この層に置き換えた。
  parish の層と所属表は、層を検証する独立の読みとして残す（`vic-parish-county.json` の `check` と検査 `tests/hist-region-sasia-l1-checks.test.mjs`）。

## 5. 地域束と植民地境の確認

官報日と改定期間を反映した地域束は211行。Victoria は37郡・52期間で、1829年からの NSW と1836年からの Tasmania の159行は、座標、日付、出典の比較で公開済みの束と一致した。1849年1月10日に16郡、1871年2月24日に37郡となり、1901年1月1日には連邦成立に伴って郡を描く期間が終わる。

両側の植民地境が表示される日には、Victoria 側の郡外周も同じ植民地境に譲る。西側の同定には Geoscience Australia の陸上境界 OBJECTID 11 を使い、Murray の州境候補は含めない。東・北側には NSW–Victoria の照合済みガイドを使う。表示に使う当時の線は1886年より前が OpenHistoricalMap、それ以降が CShapes。 [Geoscience Australia のレイヤー](https://services.ga.gov.au/gis/rest/services/AustraliasLandBorders/MapServer/2)

南オーストラリアと Port Phillip の西境は、1849年3月2日の NSW 布告で海岸から南緯36度までの Wade 測量が採用された。1850年12月7日に White の測量が Murray に到達し、1851年7月1日の分離後は Victoria 側の境となった。1850年の検査で OHM の海側への延びと Normanby・Follett の西外周が近接した。照合は陸上ガイドの末端までとし、郡内の隣り合う線を保つ。 [枢密院判決に収録された布告と測量記録](https://www.hcourt.gov.au/sites/default/files/eresources/1914/UKPCHCA/1.pdf#page=16)

同じ政体・0.25度格子で既出の束と比べた7月1日の新規被覆は、1850年が105セル（64,128 km²）、1886年と1900年が各365セル（225,629 km²）。後二年は Victoria 政体221,225 km²と、CShapes が NSW に割り当てる境界付近4,404 km²を含む。いずれも既存被覆の損失は0セル。
