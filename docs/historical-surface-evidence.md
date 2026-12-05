# 歴史地図の水陸資料

地方区分の記録率と欠損の斜線は、現在の行政区分の比較範囲を現在の海岸線で切って計算する。日付に該当する水陸資料がある場所は、その観測で地図の斜線と日付別の被覆率を補正する。現代陸域で揃える世界比較値は、同じ日の行政資料を使って別に計算する。公開地図の境界線、行政区分の有効期間、クリックで開く境界の出典はそれぞれの資料が持つ値を使う。

## 入力

- 歴史地図の図郭や調査区画は、出典を確認した水面または陸地の輪郭を RFC 7946 GeoJSON にする。各地物に `properties.surface` の `water` または `land` を設定する。地図の表示年とは別に測量・刊行された版を確認する。調査図が当時の陸側だと確認できる沿岸湿地は、恒常的な水面と区別して `land` として扱える。図郭の外や、史料が答えない部分には地物を作らない。
- JRC Global Surface Water を使う場合は、年別または月別のカテゴリ GeoTIFF を入力する。年別の常時水域と月別の水面観測をそれぞれ対応する期間だけ適用する。欠測画素と年別の季節水域は比較範囲を変えない。陸地の追加は、独立した根拠で範囲を確認した陸・内水の図郭を `--dry-domain` で指定する。沖合の検出誤差を新しい陸地にしないための条件である。[JRC の配布と版の説明](https://global-surface-water.appspot.com/download) [年別分類](https://developers.google.com/earth-engine/datasets/catalog/JRC_GSW1_4_YearlyHistory) [月別分類](https://developers.google.com/earth-engine/datasets/catalog/JRC_GSW1_4_MonthlyHistory)

## パッケージの作成

1. 入力データの所在と版を確認する。`source.json` に `name`、`url`、`version`、`licence`、`attribution` を記録する。JRC の帰属表示は `Source: EC JRC/Google` を含め、Pekel ら (2016) の DOI `10.1038/nature20584` を記録する。陸地を追加する場合は `dryDomainSource` も記録する。
2. `--from` を含み `--until` を含まない。年・月の精度を選んだ場合は各期間の初日を使用し、歴史地図で日まで確認できる場合は `--precision day` を選べる。紀元前には符号付き6桁の天文年を使う（例 `-000044`）。ラスタは Rasterio 1.5.2 で検証済み。分類値に変換済みの GeoTIFF を使い、広範囲は `--bounds 西 南 東 北` で区切れる。GeoJSON の場合は Python 標準ライブラリのみで作成できる。

```sh
python scripts/compile-historical-surface.py survey.geojson data/historical-surface source.json \
  --format geojson --from 1900-01-01 --until 1901-01-01 --precision year
```

3. コンパイラは入力の SHA-256 と、生成した GeoJSON の SHA-256 を `index.json` に記録する。複数の作業者が生成するときは作業者ごとに出力先を分ける。公開先の索引は一人の作業者が入力をまとめて更新する。公開する資料は、元の海岸・島・埋立地が残る地点、別の年代、利用規約と帰属表示を確認してからビルドに含める。ビルドに索引が含まれる場合に、アプリが該当期間の地物を同じ配信元から取得する。

画面で日付まで指定したときは、同じ場所で日・月・年の順に細かな観測を使う。同じ精度で水と陸が矛盾する範囲は、粗い年代の根拠か現在の比較用陸域に戻す。年だけが指定された場合は、その年全体を対象とする資料が適用される。観測範囲外は現在の比較用陸域を使う。

## 行政区分の原輪郭

簡略化で国境や州境の両側にできた細片を、年代付きの行政区分データ不足と区別する。同じ OpenHistoricalMap 関係、同じ階級と有効期間で、原輪郭を配布版と同じ処理で簡略化した結果が完全に一致する場合、被覆計算は原輪郭を読む。元の出典、日付、描線、クリックの記録を保つ。別版や原資料を確認できない地物は、配信済みの輪郭を使う。斜線は境界からの距離や被覆率のしきい値で消さない。

地点の履歴と境界の出典も、同じ手順で確認した原輪郭を使う。地点の全時代の履歴では、原輪郭の位置から候補を絞り、各資料の有効期間と配信輪郭を照合する。原輪郭に含まれる地点を履歴に加え、同じ版の原輪郭から外れる地点は除く。国境と行政区分の描線は、それぞれが読んでいる資料の出典を表示する。

`node scripts/build-historical-coverage-faces.mjs --generated-at <UTCビルド時刻> --retrieved-at <最後に原資料を取得したUTC時刻> Extract.json [OtherExtract.json …]` は固定した OpenHistoricalMap の Overpass JSON を受け取る。登録索引に関係 ID、原資料の SHA-256 と取得元の時刻、原文の開始・終了、対象の輪郭指紋を保存する。ブラウザは日付が合う同梱の圧縮ファイルを同じ配信元から読む。既存のクラウド生成が残した `ohm-adm34-cache/rel` を再利用する場合は、入力にそのディレクトリを渡し、取り込み元が記録したスナップショット時刻を `--source-observed-at` で指定する。[OpenHistoricalMap のデータライセンス](https://www.openhistoricalmap.org/copyright)
