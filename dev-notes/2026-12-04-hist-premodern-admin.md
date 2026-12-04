---
title: 史料に基づく共和政ローマとアンシャン・レジーム末期の行政区分
date: 2026-12-04
newsen: Chronos adds approximate administrative boundaries for parts of the Roman Republic in 60 BCE and for France's 1789 fiscal districts, with sources and reference years in the boundary card.
newsjp: Chronos で紀元前60年の共和政ローマの一部と1789年フランスの財務管区を表示し、境界情報に出典、対象年、復元の根拠を掲載します。
---

〈依頼〉紀元前・古代・中世・近世の複数大陸の未収録行政区分を、実在、境界、日付が分かる史料から増やす。現代・近現代の他担当と地域・期間を分担する。

## 史料と図形

- 紀元前60年の共和政ローマ。AWMC の Barrington Atlas 由来の [レイヤー26](https://services1.arcgis.com/GWbDzXVIBphv2Dgx/ArcGIS/rest/services/Roman_Empire_Cultural_Shapefiles/FeatureServer/26) で、[共和政の属州編成](https://www.cambridge.org/core/services/aop-cambridge-core/content/view/72F9A38F210BBF2B5FD9F7EF6AC59DBB/9781139424783c2_p19-53_CBO.pdf) と対応する図形を選んだ。サルデーニャ島とコルシカ島は一つの管区として扱う。イタリアの外枠は属州として収録対象に入れない。無名の島片には出典で所属が書かれていない。スペインとポントス・キリキアの合成図形は複数の管区にまたがる。クレタとキュレネの統合時期には[異説](https://api.pageplace.de/preview/DT0400.9781785700989_A29073834/preview-9781785700989_A29073834.pdf#page=25)があるため、60 BCE の一体の管区にはしない。Chronos 内部の天文年では −59。
- 1789年のフランス。Gay、Gobbi、Goñi の [v2 データ](https://doi.org/10.7910/DVN/T8UXHK) の地方裁判管区 435 件を財務管区別の属性 `GEN_N` で結合し、[論文](https://doi.org/10.1016/j.jhg.2024.03.008) の付図 A2 と照合。Armand Brette の地図は、[1789年1月24日付の召集書](https://www.persee.fr/doc/arcpa_0000-0000_1879_num_1_1_2947)による全国三部会の召集記録を編んだもの。財務管区とあわせて出典が別枠で扱うコルシカも収録候補に含める。[1790年の特許状](https://catalogue.bnf.fr/ark:/12148/cb337594996)は83県の別制度を定める。

いずれも資料が記述する断面を採用し、期間の両端の根拠を渡す。図形が概略であることと、表示用データの簡略化は、境界情報で別々に確認できる。先行する日付つき区分に譲る。

## 対照した別資料

- アンデス。アルゼンチン IGN の [レイヤー2](https://ide.ign.gob.ar/geoservicios/rest/services/ANIDA/circulacion_imperio_inca_SUDAMERICA/MapServer/2) の4スユを取得。[ペンシルベニア大学の資料](https://dia.upenn.edu/en/content/BOL0001Y)は4スユの上位行政区分と東側の境界の不確かさを記述する。既存束は1532年に地域で117行を描き、4候補のうち既存との面積重複率は59.4–99.4%。同じ階層として上書きするには、スユとその下位管区の区別が必要。
- 中米。UNAM の [Tribute and Political Provinces の地図](https://nahuatl.historicas.unam.mx/index.php/ecn/article/download/26547/24888#page=7) と [1519年のベクトル原図](https://commons.wikimedia.org/wiki/File:Aztec_Empire_1519_map-es.svg) を照合した。貢納圏、支配圏、独立した政治体が同じ紙面にある。公開 SVG の内境界は線で、行政面として使うには出典別の識別と位置合わせが必要。
- 東アジア。朝鮮の [国史編纂委員会境界資料](https://hgis.history.go.kr/pro_g1/intro/intro01.do) は1910年以降が中心。近世に届く[別の行政区分DB](https://www.hisgeo.info/wiki/조선_행정구역_DB)は営利利用の許諾と再配信に条件があり、時系列の全形状も提供していない。日本の [旧国・旧郡境界](https://geoshape.ex.nii.ac.jp/kg/) は非商用条件。中国 [CHGIS](https://gis.harvard.edu/china-historical-gis) の利用条件は「歴史地図の地方区分」の調書規約に記録されている。
- 低地地方の [Historical Atlas of the Low Countries](https://hdl.handle.net/10622/PGFYTM) の1500年の区分には村や荘園も含まれる。対象行を上位の行政管轄と照合できる公開データを探索した。ブラジルの初期カピタニアは[一次史料に基づく復元](https://revistas.usp.br/anaismp/pt_BR/article/view/80840/0)と照合し、現行の1536年の束に13行があることを確認した。

## 生成と面積

既存の全出版元を再処理する際に今回と無関係な資料で長時間停滞したため、公式の生成処理への入力を対象年に重なるOHM 450行と対象2出版元に絞った。既存の他の出版元の収録行との期間・外接矩形に交差がないことを確認した。既存の222行は図形・日付・出典まで一致し、全250行になった。

| Chronos の年・対象 | 追加行 | 新たに追加した図形の範囲における既存被覆 → 追加後 |
|---|---:|---:|
| 紀元前60年。アシア、マケドニア、サルデーニャ・コルシカ | 3 | 0 → 339,578 km² |
| 1789年。フランスの財務管区とコルシカ | 25 | 961 → 432,508 km² |

図形の和集合を EPSG:6933 に投影して測定。現代国別の照合は Natural Earth の区分を重ね、追加図形の外接矩形内で比較した。紀元前60年の主な増分は現在のトルコ 149,344 km²、ギリシャ 97,076 km²、アルバニア 24,398 km²、北マケドニア 23,981 km²、イタリア 23,553 km²。1789年は現在のフランスで 108,062 → 536,940 km²。歴史的な輪郭と現代の陸域の海岸線・国境の差を含むため、歴史図形全体の増分と現代国別の値は別の測定。

公開中の1789年フランスを Chronos で開き、行政線到着と MapLibre の描画完了を待って撮影した。中央部と西部に被覆の斜線が広く現れ、東部ではフランス領フランドルやフランシュ＝コンテなどの既存区分を確認した。追加候補の出典索引の回帰テストと公式のHVT生成・読戻し検査は通過した。

公開中のアプリに候補の配信データを接続し、同じ Chronos と MapLibre で描画完了後に3画面を撮影した。紀元前60年の小アジアではアシアのラベルと輪郭、マケドニアでは区分が地図に渡り境界線が描かれることを確認した。この縮尺ではマケドニアのラベルは表示されなかった。1789年のフランスではルーアン、パリ、レンヌを含む22の追加ラベルを画面上で確認し、内陸の被覆の斜線が減った。

追加28行全体で、原形を概略束と同じ方式で簡略化すると同じ図形が得られた。拡大時に使う詳細線は402,614頂点、79の断片ファイル。既存222行に対応する索引と断片は図形の一致を確認したうえで引き継いだ。海岸マークは同一形状1,807リングを保持し、新しい336リングを既存の計器で算出した。
