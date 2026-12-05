# IntMap — データセットと処理の基盤 (The GIS core)

> **この文書が正本なもの**: データセットの契約／列の型づけ規則／**属性の編集と取り消しが何を拒むか**／
> **属性値による着色**／`crs` と `sourceCrs` と**座標変換**／
> 処理の宣言と「出力が次の入力になる」規約／**各処理が何を拒み、なぜ拒むか**／**古くなった結果の扱い
> （`stale`）**／プロジェクト保存が何を保存し、何を保存しないか／幾何計算がどの面で行われ、誤差が
> どこから来るか／**地図のレイヤーがどうデータセットになるか**。
>
> 構造の骨格は [`../Architecture.md`](../Architecture.md) §7.3e、ファイルの台帳は
> [`FILES.md`](FILES.md)。取り込みの**入口**（どの形式を読むか・CSV の緯度経度列の決め方）は
> `Architecture.md` §7.3d が正本で、ここには書き写さない。

---

## 0. なぜこの層があるのか

これより前、IntMap には「データセット」という語が 2 つの無関係なものを指していた。

- **地図に載せたもの** — 落としたファイルは `ugj-<n>` という描画ソースと 3 枚のレイヤーになり、
  あとに残るのは取り込み一覧の 1 行（名前・色・ソース id）だった。**地物は描画器の中にあり、属性は
  文字列で、その取り込みに何かを訊く経路は 1 本も無かった。**
- **分析できるもの** — `js/atlas-query.js` の 5 つの内蔵表。`from` はその 5 つの名前しか取らず、
  **利用者が持ち込んだものを 6 つ目にする経路が存在しなかった。**

つまり「CSV を落としたら地図に出る」と「その CSV を他のデータと同じように分析できる」は別々の
仕組みで、後者に入口が無かった。この層は**その 1 点**を埋めるものである。

---

## 1. データセットの契約 — `js/gis-datasets.js` (`window.IntMapData`)

```
{ id, title, kind:'vector', geometryType, withGeometry, crs, sourceCrs, fields[], count, time,
  features(), provenance, createdAt, stale }
```

**#R735 以降、payload は 2 種類ある。** `kind:'raster'` は地物ではなく**数値の格子**を持ち、
それ以外（id・provenance・lineage・`stale`）は全部同じ機械である（§1.4）。

| 欄 | 意味 |
|---|---|
| `geometryType` | `Point` / `LineString` / `Polygon`（`Multi*` はその単数に畳む）／全部が一致しなければ `Mixed`／地物ゼロなら `null` |
| `crs` | **常に `EPSG:4326`**。下流（描画・内包判定・切り取り）が全部 lng/lat 度を前提にしているので、各自の暗黙の前提ではなく**値として**述べる |
| `sourceCrs` | **届いた座標系**。GeoJSON（RFC 7946 §4）・KML・GPX は仕様が WGS 84 を固定するので `EPSG:4326`、区切りテキストは `null`。⚠ `null` は「名乗っていない」であって「4326 だった」ではない。**`crs` と違う値なら「その座標系で届き、取り込みのときに 4326 へ変換した」**（§1.3） |
| `fields[]` | 列ごとに `{name, type, empty, filled, total}`（数値列は `min`/`max` も。先頭ゼロで数から外れたセルの数は `padded`）。読者が宣言すれば `typeStated` / `typeRefused` / `unit` / `unitStated` が並ぶ（§5.2） |
| `withGeometry` | **幾何を持つ地物の件数**（測定値。ラスターでは `null`）。⚠ `geometryType` の `null` は「表」「空」「格子」の 3 つを同じ答えにするので、その 3 つを分けるのはこの欄である。`count > 0` かつ `withGeometry === 0` ＝ **座標を持たない統計表** |
| `time` | **時刻の宣言、または `null`**（§1.5）。⚠ `null` は「時刻の宣言が無い」であって「時刻が無い」ではない |
| `timeRefused` | 宣言が実データで**成り立たなかった**理由（`{why, detail}`）。宣言を写して持つのではなく**検証して**持つので、この欄が「誰も述べていないことを述べてしまう」ことを防ぐ |
| `features()` | 地物の配列を読む。属性表は `attributeRows(from, count)` で表示範囲だけを読み、地図で位置を表示する操作で `geometryAt(index)` から該当行の図形を得る。 |
| `provenance` | 札ではなく**レシピ**（§3） |
| `stale` | `null`＝「この地物はこのレコードのレシピが出すもの」。`{why, since}`＝**上流の再計算が失敗したので、前の引数での答えが残っている**（§4.1）。レコードは常に `null` で生まれる——作り直しはフラグを消すのではなく**新しいレコードを作る**ので、消し忘れという状態が存在しない |

CSV・ワークシートは、座標列や WKT が一部の行で欠けても元の行順と属性を保持する。全行の件数は `count`、地図に置ける件数は `withGeometry` で分かる。

### 1.1 列の型は列名ではなく値で決める

⚠ **先頭ゼロのセルは符号であって数ではない（#R735）。** 十進の記法に無意味な先頭ゼロは無いので、
それが付いているセルは**識別子を綴ったもの**である。この規則が無かった間、`"01100"` は `number` と
判定され、`js/gis-ops.js` の比較は全部 `asNumber` を通るので **`"01100" == "1100"` が真**だった
——統計を隣の自治体に結合し、大きさを持たない列に min/max を印字する。
⚠ **規則は記法であって、列名の一覧ではない**（`/code|id|_cd$/` は
`.agents/rules/no-ad-hoc-hardcoding.md` が禁じる形で、次の国の綴りを取り落とす）。
`0`・`0.5`・`-0.25`・`0e3` は数のまま（そのゼロは有意）、`01`・`00`・`+007` は数ではない。
外した件数は `fields[].padded` に載るので、読者は「番号なのに計算できない」理由を見られる。

- **`number`** — 空でない値が**全部**「セル全体が数」として解けるとき。`12 km` は text（`parseFloat`
  が 12 と言い、その列は合計できるふりを始める）。
- **`date`** — 空でない値が全部**年から始まる ISO-8601 系**で解けるとき。⚠ `Date.parse` だけに任せない
  ——`03/04/2020` は**読む人によって違う日**になり、意味が読者で変わる列は text より悪い。
- **`text`** — それ以外。
- **空セルは型を決めない。** 900 個の数と 3 個の空白は「空白 3 個の数値列」で、そこで text と言うと
  列全体から算術を取り上げる。空セル数は判定の隣に持つ。
- **同点は `number` が勝つ**（`2020` は両方に解ける）。裸の年は数として比較・集計でき、時間軸として
  使いたい読者も何も失わない。

⚠ **列名の一覧（`lat`・`pop`・`年` …）で決めない。** それは
[`../.agents/rules/no-ad-hoc-hardcoding.md`](../.agents/rules/no-ad-hoc-hardcoding.md) が禁じる
「事例ごとの記述」で、書いた人が思いついた列については当たり、**次に来る列を黙って誤判定する**。

⚠ **この判定は 1 か所にしかない。** `js/gis-ops.js` は自分の出力の列を `IntMapData.typeColumn` で
型づける。2 つ持つと、**パネルでは比較できて問い合わせではできない列**という形で必ず離れる。

安全整数の範囲を超える整数文字列は、丸めた数値として型推定や条件比較に使わない。
文字列として宣言された列のフィルターと横断照会は、元の文字列表現で比較する。

### 1.2 列の集合は全地物の和集合

先頭の地物の鍵ではない。GeoJSON は地物ごとに違う属性を持てるので、`features[0]` だけを読むと
**途中から始まる列が全部落ちる**。

---

### 1.3 座標変換 — `js/gis-crs.js` (`window.IntMapGisCrs`)

内部形式は経度・緯度に統一したままで、**変わったのは入口**。取り込みは
① GeoJSON の `crs` メンバ（`urn:ogc:def:crs:EPSG::NNNN` / `EPSG:NNNN` / 旧 `{"type":"EPSG",…}`。
`OGC:1.3:CRS84` は経度が先の WGS 84 なので 4326 と同じ）を読み、
② 4326 でなければ **proj4 で実際に変換**し、`sourceCrs` に**元のコード**を残す。

⚠ **EPSG の一覧を持たない。** 使える定義の出どころは 3 つの**規則**だけ:
proj4 自身が知るもの（4326 / 3857 / WGS84）、**UTM の算術**（`EPSG:326NN`＝北半球 zone NN・
`327NN`＝南半球。zone は 1..60）、読者が `define()` で渡した WKT または proj 文字列（`.prj` の中身）。
⚠ **③ には呼び出し元が 2 ラウンド無かった**（規則は在り、`.prj` を渡せる経路が無かった）。いまは
Shapefile の `.prj` がそれで、`js/geo-import.js` が変換の**前に**登録する——だから
`EPSG:6675` のような、内蔵の表が知らない国の座標系が**ファイル自身の定義**で読める。
GeoPackage の `gpkg_spatial_ref_sys` も同じ形の WKT を持つ。⚠ AUTHORITY を述べない `.prj` は
`PRJ:<基底名>` という**定義そのものの名前**で登録する——EPSG 番号を発明しない。
それ以外は **`crs-unknown` で断る**——近い定義を当てない。

⚠ **出力は常に `[lng, lat]`**。変換後に |緯度| > 90 なら `crs-axis-suspect` で断る。軸順序を
取り違えた変換は例外を出さず、地物を世界の裏側に静かに置くので、**測って拒む**。

⚠ **「述べていない」と「度ではない」は別**。座標が度の範囲に収まらないファイル（区切りテキストは
座標系を名乗らない）は `looksProjected()` が**測り**、`crs-not-stated-and-not-degrees` で取り込みを
断る。⚠ この判定は `IntMapGeodesy.sanitizeFeatures` **より前**に置く——あれは緯度を ±89.9999 に
**クランプ**するので、後ろに置くと投影座標が「北極に載ったもっともらしい形」になって証拠が消える。

変換できないファイルは `crs-unsupported` で**取り込みごと断る**。⚠ **黙って 4326 として置かない。**

---

### 1.4 数値ラスター — `kind:'raster'` と `js/gis-raster.js` (`window.IntMapGisRaster`)

```
{ id, title, kind:'raster', crs:'EPSG:4326', sourceCrs, width, height,
  grid:{ west, north, pixelLng, pixelLat }, bands:[{name,unit,nodata,categorical,quantity,classification}], time,
  read(bandIndex), raster(), provenance, createdAt, stale }
```

**なぜ在るのか。** アプリの中には数値グリッドを読む経路が既に幾つもある（降水・気温・土地被覆・DEM）が、
どれも専用の読み手の中にあって、**処理器を向けられる相手ではなかった**。だから「この区域の人口」
「区域内の標高分布」「土地被覆ごとの面積」は 1 つずつ別の機能として作るしかなく、どれも次の分析へ
繋がらなかった。

- **行は北から南へ進む**（row 0 の中心緯度は `north − pixelLat/2`）。`pixelLng`・`pixelLat` は**常に正**。
- `read(bandIndex)` は長さ `width*height` の数値配列（row-major）。**`raster()` が扉**で、`features()` と
  同じ理由でそこに在る——4,000 × 4,000 は倍精度で 128 MB あり、一覧や連鎖や保存は metadata しか要らない。
- **`NaN` は常に欠損**で、バンドごとの `nodata` もそれとして扱う。⚠ 欠損を 0 で埋めない（0 は海面の標高で、
  雨量ゼロである）。
- **格子が格子でないものは登録の時点で拒む**（幅が整数でない・画素の大きさが 0 か負・`read` が関数でない）。
  そこを通してしまうと、以降の標本は全部**黙って間違う**。
- 登録とマスクはバンドの宣言を継承する。再標本化は欠損表現を `NaN` に統一し、画素の範囲が
  変わるときの非按分処理では画素総量の宣言を外す。面積按分 `sum` に画素総量以外の宣言を渡すと
  `resample-quantity-incompatible` になる。
- **バンドはその格子の列である。** `fields[]` にバンドが並ぶので、パネルの「どの列で」がそのまま
  「どのバンドで」になる（一つの操作、二つの実装を作らない）。

計器（`js/gis-raster.js`）が持つのは格子の算術だけ:
**地点値**（`nearest` / `bilinear`。⚠ **欠損を混ぜない**——隅のどれかが欠けたら nearest に落ち `partial`
を添える。実測の理由は `js/map-readout.js` の注記＝void 1 つと実測 3 つの混合が −7,800 m を出した）／
**区域内集計**（画素の所属は**中心の内外**で決め、平均は**面積重み付き**＝緯度で画素の面積が変わるので
単純平均は高緯度を過大に重く数える。`areaKm2` と `valueAreaKm2` を**両方**返すので「一部だけ」が見える）／
**値ごとの面積**（分類の格子だけ。測定値は `values-not-integer` で拒み、勝手に丸めない）／
**条件による抽出**（比較の正本は §2 の `evalCondition`）／**同じ格子同士の差分**
（⚠ 格子が違えば `grid-mismatch` で拒む——再標本化は**選択**であって、差分の中で黙って行えば全画素が
誰も名づけていない補間の合成になる）。

⚠ **既存の数値レイヤーは `fromSampler()` / `IntMapGisLayers.toRaster()` でこの契約に入る。** 1 画素 1 await
なので**中止でき、進捗を報告する**（§2.6）。焼いた格子は「レイヤーの標本」であることを provenance が述べる。

### 1.4a 格子の入口 — GeoTIFF / COG (`js/gis-geotiff.js`)

**#R749 まで、格子を持ち込む汎用の入口は 1 つも無かった。** アプリの中に数値グリッドを読む経路は
幾つもあったが（降水・気温・土地被覆・DEM）、どれも専用の読み手の中にあり、読者が自分のファイルを
落とす先は無かった。⚠ **依存は足していない**——TIFF 6.0 を自前で読む（前例は
`js/gis-geopackage.js` が依存を足さずに SQLite を読むこと）。

PixelIsPoint の基準点は画素の中心を指す。読み込み時に列・行の基底ベクトルの半分ずつを引いて画素の隅へ合わせる。回転した画像と縮小版にも同じ変換を使う。

GDAL がバンドに倍率やオフセットを宣言しているときは、まず生の値を `rawNodata` と照合して欠測を `NaN` にし、
有効な値に `raw × scale + offset` を一度だけ適用する。バンドに `unit`、`rawNodata`、`scale`、`offset`、`scaleApplied` を運ぶ。
宣言のない縮小版は元画像の宣言を継承する。STAC の倍率を使う光学画像比較は、TIFF で変換済みならその物理値を使い、
TIFF が倍率もオフセットも持たない場合に STAC の宣言を使う。TIFF が欠測値を持たなければ、STAC が示す生の欠測値も変換前に照合できる。

読むもの: II/MM 両バイト順・strip と tile（**COG は tile の TIFF**）・無圧縮／LZW／Deflate／
PackBits・predictor 1 と 2・uint / int / float × 8〜64 bit・ModelTiepoint+PixelScale と
ModelTransformation の両方・GeoKey の CRS・`GDAL_NODATA`・複数 IFD（**フル解像度を読み、
overviews は数だけ報告する**）。

⚠ **扱えないものは名前を付けて断る**（`refusals()` がその一覧を持つ）。BigTIFF・JPEG-in-TIFF・
登録名つきのその他の圧縮・8 の倍数でない bit 深度・PlanarConfiguration 2・**地理参照の無い TIFF**。
最後のものは他と種類が違う——**どこにあるかを述べていない画像は地図ではなく絵**で、どこかに置けば
それは誰も述べていない主張になる。

⚠ **`read(i)` は扉である**（§1.4 と同じ理由）。開いただけでは画素を 1 つも展開しない。

### 1.4c URL の COG を、必要な窓だけ読む — `js/gis-cog.js` と `data.gis` の `url:` 入力

`readUrl` は HTTP Range で窓だけ読める読み手だったが、**呼び手が 0 だった**——自分のファイルを落とした
読者以外に、格子の入口は無かった。いまは `data.gis` の入力に `"url:https://…"`（裸の https 住所も可）を
渡せる。⚠ **格子の枠だけ**（URL は GeoTIFF＝場を指すので、地物の枠は `url-needs-a-grid-slot` で断る）。

- **窓と解像度は呼び手のもの**（`acquire.bounds / width / height`。述べなければ `raster-sample-needs-window`）。
  `levelFor` が**その解像度を満たす最も粗い overview**を選び、`readRegion` が窓を覆うタイルだけを取る
  （実測: 512×512 の float32 を 128 タイルで置き、2°×1° の窓は全体の半分未満のバイトで済む）。
- **再標本化の既定は `nearest`**。分類値の意味を保ち、`acquire.method` を指定したときは量に合う方式かを §1.4b と同じカーネルで検査する。
  面積方式の検査条件は `acquire.footprint` / `footprintTolerance` で渡せる。方式・level・`meets`・要求数は由来と解像度に残る。
- 先頭と後続のすべての部分応答で、開始位置・終了位置・全長・受領バイト数を照合する。複数の部分を
  組み合わせるには同じ強い ETag または呼び手が確認した不変の資産版が要る。反経線の両窓は同じ TIFF
  取得セッションを共有する。メモリと Cache API の中継チャンクは同じ 24 時間の鮮度を使い、版を固定
  した資産はその版のキーで再利用する。Atlas では強い ETag を取得時に照合し、窓・格子・観測・帯・処理条件が
  一致する保持済みのデータセットを再利用する。窓を変えた場合も同じ版で重なる TIFF ブロックは既存の復号バッチ
  1 回分を上限に再利用する。停止は通信、復号、再標本化、登録まで伝える。
- **`coverage` はファイル自身の事実から**: 窓がファイルの内側で解像度も満たせば `all`、外へ出る・ファイルが
  粗いなら `partial` と理由。外側は **NaN**（0 で埋めない）。
- **断るもの**: http（CSP も https のみ）・URL に資格情報・CRS を述べない（`crs-not-stated`）・Range 非対応（`range-unsupported`）・HTTP エラー。
  ⚠ **投影座標系の COG も読める**（UTM・Web メルカトル等。窓の周を歩いてファイルの CRS へ運び、そこで読み、
  最終格子の座標を `gis-warp.js` で元の CRS へ直接逆写像する。読取窓の対辺が弯曲する分を 4 隅でなく周で測る）。⚠ **日付変更線をまたぐ窓は ±180 で割って両側を読み、1 枚に縫う**
  （窓は `[170,-20,-170,-10]`（west > east）でも `[170,-20,190,-10]` でもよい。答えの格子は呼び手の west から始まる連続経度で、180 を越えて続く。
  ファイルがその片側を持たない（UTM ゾーンのファイルは線で終わる）半分は **NaN で、`window-extends-past-the-file` と言う**。`coverage.acrossAntimeridian` が継ぎ目と各半分の `read`/`absent` を述べる）。
- 出来たものは**登録された格子のデータセット**なので、`rasterMask`・`zonal`・`sample`・書き出し・
  `map.drawDataset` がそのまま効く。`provenance.kind = 'url-raster'`。

⚠ **失敗は応答から名指す**（`js/gis-http.js`、実在サービスでの実測は `dev-notes/2026-11-19-gis-live-probe.md`）:
`fetch-failed` は「ホストは応答するが CORS ヘッダが無く、ページから読めない」を `corsBlocked`（`no-cors` の HEAD が opaque で返ることで観測）、
`http-status` はサーバ自身の言葉（`serverSaid`）と別オリジンへの転送（`redirectedTo`）を運ぶ。ログイン画面が 200 で返るものは
「Range 非対応」ではなく `http-status`（200・画面）。`s3://bucket/key`（STAC の資産が使う）は https の virtual-host 形（ドット付きは path 形）へ
**導出**して読み、`source.derivedFrom` に元の綴りを残す。署名付き URL が要る供給元は、**カタログが述べていること**から署名する（`gis-remote.js` の `signHref`: コレクションの `storage:schemes` がそのアドレスの置き場を述べ、カタログ登録（データ）の `sign:{kind,token}` が署名の取り方を述べる。供給元の名前はコードに無い）。述べていなければ `no-signer` で、ホスト自身の言葉が残る。**CORS を送らないホスト**（Copernicus DEM・ESA WorldCover の S3 バケット）は、`js/gis-fetch.js`（3 つの読み手が共有する fetch）が、`no-cors` の探りで「ホストは応答するが CORS が無い」と**証明されたときだけ** Edge Function `gis-fetch`（`supabase/functions/gis-fetch`・**許可リストではなく原則**: https・既定ポート・資格情報なし・**公開アドレスにだけ解決される名前**（転送の各ホップも同じ問い）・バイト数に上限のあるデータの読み（ページは断る）・URL と範囲以外は何も転送しない・**プロジェクト全体のバイト予算（閉じる側に倒れる）**と呼び手ごとの予算・停止スイッチ `GIS_FETCH_DISABLED`）経由で読む。1 MiB チャンクで取り、メモリ→Cache API（1 日）で再利用し、失敗は保持しない（⚠ Supabase の CDN は Range 応答を共有しない——実測 `CF-Cache-Status: DYNAMIC`。再利用はブラウザごと）。COG の直結 206 応答が CORS で `Content-Range` や強い ETag を公開しない場合、読めないヘッダを中継経由で取得する。すべての範囲で上流の開始・終了・全長・版を照合する。中継の拒否（`disabled`／`budget_exhausted`／`rate_limit`／…）は**中継のものとして**名指し、CORS とは言わない。ログイン画面（ERS など）は `upstream_is_a_page` と転送先で述べる。計器は `node scripts/gis-live-probe.mjs`（ネットワーク要・CI では走らない）。

### 1.4d URL の地物コレクションを読む — `js/gis-ogcapi.js` と `data.gis` の `ogc:` 入力

OGC API – Features（OGC 17-069r4。WFS の後継）のコレクションを、`data.gis` の入力 `"ogc:https://…/collections/<id>"`
で渡せる。⚠ **地物の枠だけ**（格子の枠は `ogc-needs-a-vector-slot`）。

- **`data.gis` から使う欄は `bounds` / `limit` / `cursor` / `time` / `filter`**（`time` は Part 1 の Core にある `datetime` として `/items` へ送る）。`where` / `fields` は**名前を挙げて断る**
  （`ogc-param-not-supported`）——サーバが黙って無視した条件は「別の問いへの完全に見える答え」になるため。
- **CQL2 `filter`（テキスト）は `js/gis-ogcapi.js` の `readItems` が持つ**: API ルートの `/conformance` が Features の filter クラスと
  `cql2-text` の**両方**を述べているときだけ `filter` / `filter-lang=cql2-text` を送り、述べていなければ `ogc-filter-not-declared` で断る
  （条件を無視した完全に見える答えを返さない）。`data.gis` の `where` との結線は未（`where` は構造化条件で、CQL2 への翻訳は別の仕事）。
- **上限を発明しない**: `limit` を述べなければ**サーバ既定の 1 ページ**を読み、サーバの `rel=next` を `next`
  （＝次の `acquire.cursor`）として返す。述べれば、その件数に届くまでページをたどる（最後のページは切らず、
  超えた分もそのまま報告する——切ると `next` が行を飛ばす）。
- 反経線をまたぐ CRS84 の範囲は、西端が東端より大きい標準の形で送る。サーバがその範囲を 400 または 422
  で拒む場合は二窓で取得し、安定 ID で重複を除く。完了した窓の `served` や、後続ページで障害が起きた窓の
  `interruption` は `coverage.parts` に残る。`next` は両窓の未取得ページを示し、再開時に完了済みの窓を取得し直さない。
- **`coverage.completeness:'all'` はサーバの述べ方**: 最後のページに next が無く、数えるサーバなら
  `numberMatched` が登録件数と一致し、安定 ID に重複がない。応答 URL を基準に相対リンクを解決する。重複地物は一度だけ登録し、受信数・一意数（全件に ID があるとき）・重複数を `coverage.received / unique / duplicates` に返す。⚠ **カーソルで着いたページは、最後でも `all` と呼ばない**（このデータセット
  は収集の一部。`continues:false` が「この先は無い」を言う）。
- **カーソルは呼び手が送り返す URL** なので、https かつ**同じオリジンのときだけ**たどる（別オリジンは
  `cursor-not-recognised`）。サーバの next が別オリジンなら `ogc-next-elsewhere`、自分自身を指すなら `ogc-next-loop`。
- 登録されるのは `provenance.kind='url-features'` のベクタのデータセット（座標は標準の既定 CRS84＝経緯度）。

### 1.4e データの所在を探す — STAC 検索（`stac:` 入力）

`"stac:https://…/search"`（STAC API の item-search。Planetary Computer・Earth Search 等）を地物の枠に渡すと、
**項目（item）の一覧**がデータセットとして返る。図形、項目とコレクションの ID、検証した観測時間軸、
各ファイルの `asset:<key>`（項目のアドレスを基準に解決した URL）、`asset-bands:<key>`（帯の測定情報）、
`asset-time:<key>`（観測時刻とその出所）を持つ。
選んだ行の URL を `url:` に渡すときは `acquire.assetSource:{dataset,item,key,collection?,version?}` で行とファイルを特定できる。
`data.gisRemote` の取得ではシーン選択時に同じ帯情報が渡る。

STAC Raster の `raster:bands` と `bands` を同じ帯の契約に読み込む。資産の帯配列は項目の帯配列全体を上書きする。
倍率・補正・欠測・単位・解像度は資産の帯、資産の共通値、継承した項目の帯、項目の共通値の順に使う。
TIFF に測定宣言があればそちらが優先で、生値の欠測を除いてから
一度だけ物理量へ変換する。帯には採用値と出所を残す。資産に日時があれば項目の日時より優先し、要求時刻に合うかを
読取前に照合する。面積を覆っていても有効画素や解像度が不足していれば候補を探し、細かいデータで置き換えられた粗い
結果にはその記録を残す。投影座標の COG は範囲内の端と内部で画素寸法を測り、確認した最小寸法で overview を選ぶ。
`requiredDx` と `requiredDy` はその判定に使った元の座標系での寸法で、`evaluated` は評価方法を示す。

温度帯は `temperature` に絶対値（`absolute`）、差（`difference`）、偏差（`anomaly`）を記録できる。
絶対温度同士の差は温度差になり、差と偏差の単位換算はオフセットを加えない。GIS プロジェクトと GeoTIFF の書き出しはこの帯情報を保持する。

取得条件は `bounds`・`time`・`limit`・`cursor`・`method`・`collections`・`ids`・`intersects`・`query`・`filter`。
POST ページの `next` には、元の要求、続きのメソッド・ヘッダ・本文が含まれる。同じ検索先の
`acquire.cursor` へ返すと、元の要求を基準に `merge` を適用して続行する。署名付き資産などの利用可否は
ファイルを取得した段階で分かる。

### 1.4b 格子を合わせる — `js/gis-warp.js` (`window.IntMapGisWarp`)

GDAL の warp が担っている役——**座標系・解像度・範囲・再標本化・NoData を 1 つの層で扱う**。
`to4326(grid,{method})` / `resample(grid,target,{method})` / `align(a,b,{rule})` / `methods()`。

- ⚠ **`method` に既定が無い。** 省略は `resample-method-not-stated` で断る。黙って選んだ補間は、
  §1.4 が差分について拒んでいるものと同じ——**誰も名づけていない補間の合成**である。
- ⚠ **欠損の規則を写さない。** 値はすべて `IntMapGisRaster.sample` が出す（隅が欠けたら nearest へ
  落ちて `partial` を数える、という 1 つの規則を 2 か所に持たない）。
- ⚠ **分類の格子を bilinear で補間しない。**「3」と「5」の中間の「4」は別の分類であって中間ではない。
  ただし**整数だから分類だとは推測しない**——明示の `categorical`、カテゴリーの `quantity`、または `classification` を使う。
- **逆写像で走る**（出力画素の中心 → 4326 → 入力 CRS → 入力の画素）。順写像は穴を作る。
- **出力範囲は周を 1 画素刻みで歩いて求める**——投影された辺は度では曲線なので、四隅では足りない。
- `align` の**規則は呼び出し元が述べる**（`finer` / `coarser` / `first`）。交差が空なら `grids-disjoint`。

- 経度の 360° 折り返しは地理座標で行う。投影座標と入力画素の列・行は折り返さない。
  全周を覆う地理格子の補間と面積集計は日付変更線の両側のセルを参照する。`align` で共有範囲が
  経度方向の二つの区間になる場合は `align-intersection-disconnected` を返す。
- `mosaic` の結合範囲は両方の経度区間を含む最短の範囲。格子原点と画素の刻みが一致する入力は
  画素を直接コピーし、残りだけを指定した `method` で再標本化する。
  `rule` は解像度を選び（`first` が既定、`finer` と `coarser` も指定可）、
  `overlap` は両方に有効値がある位置の値だけを決める。双方が同じ分類体系や量を宣言したときに
  その宣言を一つの帯に引き継ぎ、互換でない分類体系や分類の平均は拒む。
- 最近傍の warp と mosaic は出力格子の最大 128 位置を独立した逆算で照合する。結果の
  `spatialIntegrity` は照合対象、件数、不一致数を持つ。mosaic が非最近傍で再標本化した入力は、
  結合を照合した事実を `aligned-grid-coordinate-samples` で示す。補間そのものの独立照合は未実施と分かる。
  `raster-integrity-failed` の場合は出力を登録せず、成功時は `provenance.integrity` を
  Atlas のツール、描画結果のデータセット、既存の Goal Verifier へ渡す。
  座標照合、量・分類の継承、地図への描画、依頼の達成はそれぞれ別の事実として扱う。

⇒ §1.4 の `grid-mismatch` は**今も正しい拒否**だが、行き先ができた: *「`js/gis-warp.js` で明示的に
合わせてから、もう一度」*。

#### 1.4b-1 出力格子を丸ごと抱えない — 受け皿とメモリの会計

再投影が抱えるもののうち、**W·H·バンド数 の出力**だけが走行中ずっと生き、しかも最大である
（4096² の float64 が 1 バンド 128 MiB、4 バンドで 512 MiB）。予算はそこに効いていなかった。

- **`opts.sink`** ＝ 出力の書き出し先。`write(window)` が必須で、`begin(decl)` と `end(summary)` は
  任意（どれも async でよい）。窓は `{row0, rows, width, bands:[Float64Array(rows·width), …]}` で、
  **窓ごとに確保して渡し切る**（非同期の受け手が 1 枚持ったままでも書き潰されない）。
  受け皿が拒んだらその場で `warp-sink-failed`——**落ちなかった窓のぶんを数えた報告を作らない**。
  ⚠ `begin` の `attempt` が 2 以上なら**やり直し**である（扉が途中で失敗すると全画素を歩き直す）。
- 受け皿を渡すと、**幾何ブロックと出力窓が同じ行数**になる（どちらも「出力 1 行あたり何バイト」で
  効くので、1 つの行数が両方を決める）。受け皿があるのに予算が誰にも述べられていなければ
  `warp-budget-not-stated` で断る——**この層が既定の上限を発明しない**。
- **予算の数はここに書かない。** `opts.budgetBytes` か、渡された扉の `budgetBytes()`（正本は
  `js/gis-worker.js`）。どちらも無ければ**予算は無い**（null）であって、0 でも既定値でもない。
- **`report.memory`** が実際に抱えたものを述べる: 固定分（復号済みのソース・緯度軸・隅の行）と
  選べる分（幾何ブロック・出力窓、または丸ごとの出力）、`peakBytes`、`overBudget` とその `reason`。
  ⚠⚠⚠ **予算は作業の上限ではない**（`CONSTITUTION.md` §5）。予算に収まらない出力は**拒まれず、
  ブロックを 1 行に縮められもせず**、`output-resident-no-sink` として**述べられる**——出口は受け皿を
  渡すことであって、答えを小さくすることではない。

#### 1.4b-2 外へ誤る箱は**ふるい**であって**面積**ではない

areal の再標本化は出力画素が入力画素を**どれだけ覆うか**で重み付ける。渡していた footprint は
四隅を逆変換して得た**外接矩形**で、それは前段のふるいとしては正しい（外へ誤るのが唯一許される向き）
が、**重みとしては誤っている**——回転や投影の下では箱は出力画素が覆っていない地面を含み、
`average` は誰も訊いていない地面の上の平均になり、`sum` はその上に総量を配ってしまう。
どれだけかを、誰も測っていなかった。

- **`box`（既定）は 1 バイトも変わっていない。** 変わったのは、areal の画素ごとに四隅の四角形の面積と
  箱の面積を比べ、**格子全体での最悪の超過**を出した画素とともに `report.footprint.boxExcess` に
  載せること（北向きの resample では構成上ゼロで、報告もそう言う）。
- **`opts.footprint:'exact'`** は**決定**である。出力画素の輪郭を**環**として組み、辺は「中点の真の像が
  弦から `opts.footprintTolerance`（**元画素を単位**）以内」になるまで分割する。⚠ **辺は 1 度だけ
  分割して両隣の画素が共有する**——別々に分割した 2 枚は許容幅までしか一致せず、その差は
  footprint の隙間か重なりになって `sum` の総量が保存されなくなる。環は `js/gis-raster.js` が
  `sampleCellForms()` の `ring` として受け、**入力画素 1 枚ずつに対して切る**。
  ⚠ 許容幅に**既定は無い**（`warp-footprint-tolerance-not-stated`）。areal でない方式に付ければ
  `warp-footprint-not-areal`、ラスタ側が環を取れなければ `warp-footprint-unsupported` で、
  **近似を厳密と名乗らない**。⚠ 別スレッドへは運べない（`exact-footprint-not-in-worker`）。
- **行の緯度も近似である。** 1 行を 1 つの緯度で代表させるのは北向きの度格子でだけ厳密で、
  UTM の行は反る。左右の端の列で同じ行の縁を測り直し、重み（∝ sin φ の差）の**相対誤差の上界**を
  `report.footprint.latAxis.maxWeightError` に載せる。`opts.areaTolerance` を述べればそれが**約束**に
  なり、満たせなければ `warp-accuracy-outside-tolerance`、測れなければ `warp-accuracy-unmeasured`
  ——**測れなかった数を「満たした」と報告しない**。
- ⚠ **既知の限界**: 出力画素を切り落とすかどうかは、今も**その画素の中心**が入力格子の中に落ちるかで
  決まる（外なら `clipped` として void を書く）。`exact` が精密にするのは覆いの**重み**であって、
  この判定ではない——縁に半分かかった出力画素は、中心の側で全か無かに決まる。

### 1.5 時刻 — 宣言し、検証する

```
null                                          何も宣言されていない（≠ 時刻が無い）
{ kind:'instant',  field }                     地物ごとに 1 瞬
{ kind:'interval', startField, endField }      期間（どちらの端も空＝開いた端でよい）
{ kind:'track',    timesField, elevationField } 位置 1 つごとに 1 時刻（と標高）
{ kind:'constant', start, end }                データセット全体が 1 瞬／1 期間（レイヤーの有効時刻・
                                               ラスターの時期）
```

⚠ **宣言は実データに対して検証され、成り立たないものは名前で拒まれる**（`timeRefused`）。
呼び出し側が言ったことを写して持つのは、`.agents/rules/historical-verification.md` が禁じる形＝
**誰も述べていない主張が欄に入っている**状態である。

⚠ **`track` は取り分け信用できない。** 並行配列が時間軸であるのは**その長さが位置の数と等しい間だけ**で、
IntMap にはまさにそれを壊す経路がある——`js/geodesy.js` の `sanitizeFeatures` は直せない位置を**落とし**、
第 3 の座標成分を**畳む**（だから標高は座標の中ではなく**隣に**運ぶ）。位置 1 つが落ちれば以降の時刻が
全部 1 つずれる。だから長さは**地物ごとに測り**、1 件でも合わなければ宣言全体を拒む。

⚠ **暦にある日だけを受ける**（#R774）。`asDate` は形だけを見て `Date.parse` に渡していたので、
`2026-02-30` が **2026-03-02** に、平年の `2026-02-29` が **3-01** に、`2026-04-31` が **5-01** に
黙って化けていた——述べられた年月日を UTC で組み直し、組み直した日が同じ年月日を述べるときだけ受ける
（月ごとの日数表を書かない。うるう年の規則は暦の側が既に持っている）。時刻・タイムゾーンが付いていても
判定するのは**述べられた暦日**で、瞬間そのものはこれまでどおりゾーンを反映する。

⚠ **`constant` は `start ≤ end` が要る**（#R774）。終わりが始まりより前の期間は期間ではないので
`time-constant-reversed` で拒む（両端が同じ瞬間は長さ 0 の期間で、拒まない）。`interval` は行ごとに
数え、逆転した行は `readable` に数えず `reversed` に載る——全行が逆転していれば既存の
「1 行も読めない宣言は拒む」規則がそのまま `time-unreadable` を返す。

⚠ **裸の年はその年 1 年**である。`asDate` は `1889` を ISO の年接頭辞として受け、
`1889-01-01T00:00:00Z`＝**1 ミリ秒**を答える——年の列に対して「1889 年」の窓がほとんど何も掴まなくなる。
だから年の規則を**先に**訊く。⚠ 年の作り方は `Date.UTC` ではない（100 未満の年が 1900+y になる・#R602）。

#### 1.5.1 ⚠⚠ 有効時刻と記録時刻は別の欄で、2 つの形から出来た答えの有効時刻は入力の期間から導く

- **有効時刻（valid time）＝ `time`**: それが**世界で**成り立っていた期間。**記録時刻（transaction time）＝ `provenance.recordedAt`**
  （演算の出力）／`readAt`（取り込み）／取得の `at`: **この記録が作られた**瞬間。両者は混ぜない——1914 年の国境を 2026 年に取り込んでも、
  有効時刻は 1914 年のまま。`recordedAt` は演算が走った瞬間で、**再実行の鍵ではない**（レシピは op・入力・params だけ。§4）。
- **形が 2 入力から出来る演算は、入力の期間から出力の期間を導く**（`js/gis-ops.js` `vectorOutTime`）。どちらが形を出すかは**走者が述べる**
  （ラスターの `shapeOnly` と同じ形・§3.1。op ごとの表を別に持たない）。何も述べない op は従来どおり第 1 入力の宣言。
  | 走者の陳述 | op | 出力の期間 |
  |---|---|---|
  | `intersection` | `intersect` | 両入力の期間の**重なり**。重ならなければ期間を述べず `timeRule.result:'disjoint'`（空の期間ではなく「述べられない」） |
  | `union` | `union` | 両者を**括る**期間。間に隙間があれば `timeRule.contiguous:false`（誰も述べていない隙間を黙って埋めない） |
  ⚠ **述べていない入力が 1 つでもあれば、期間は述べない**（`timeRule.result:'unknown'`・各入力の期間は `provenance.inputTimes` に残る。「述べられていない」は「述べられていない」のまま）。
  ⚠ **行ごとの軸（`instant` / `interval`）は 1 つの宣言では合成できない**。形を出す演算は §1.5.2 の規則で**出力の行ごと**に組の期間を書く。それを書かない演算（`union`）は第 1 入力の軸を保ち、`timeRule.result:'row-wise'` で「規則は適用していない」と述べる。
  `difference` / `clip` は第 1 入力の期間のまま（もう一方は形を選ぶだけで、出力の行はそれが述べたものではない）。`aggregate` と各 join は §1.5.2。
  検査 `tests/time-spatial-base-checks.test.mjs`・`tests/spatiotemporal-join-checks.test.mjs`。

#### 1.5.2 ⚠⚠⚠ 複数入力の演算は、時間の条件と継承を 1 つの規則で扱う——`when`・行ごとの期間・地理的定義

`join`・`spatialJoin`・`nearestJoin`・`timeJoin`・`aggregate`・`intersect` は同じ部品 `makeTimeKit`（`js/gis-ops.js`）を使う。op ごとの分岐は無い。

- **入力の役割は走者が述べる**: `shape`（出力の行が存在する根拠）／`attribute`（値を供給するだけ）。出力は、述べた入力の期間の**重なり**だけ有効。
  期間を述べない `attribute`（統計 CSV など）は期間を**狭めず**、`timeRule.unstatedAttributes` に**名指される**（1914 年の国境に期間の無い表を結んでも国境の期間は消えない）。期間を述べない `shape` なら出力の期間は述べない。
- **時間も含めて照合する**: 5 つの op に共通の `when`（`overlaps`/`within`/`contains`）・`at`・`from`・`to`・`ends`。左の行の期間（`at`/`from`/`to` を述べれば**それが左の軸の代わり**）と右の行の期間が `when` の関係にある組だけが相手になる（半開・`ends` の読みは `timeJoin` と同じ）。
  - `join`（キー）: 時間条件があるとき、**同じキーが右に何行あってもよい**（同じ単位の期間ごとの行）。重複の拒否は「**1 つの左の行について、条件を通った行が複数**」のときだけ（`join-right-not-unique`・`detail:'several-rows-hold-at-that-time'`）。条件が無ければ従来どおり。
  - `nearestJoin`: 条件は**候補を絞る**。「当時有効だったもののうち最も近いもの」で、全体で最も近いものに後から時間を当てるのではない。
  - `aggregate`: 区域が有効な間に有効だった member だけを集計し、答えの期間は「区域の期間 ∩ 使った member の期間を括る範囲」。
  - `when` なしで `at`/`from`/`to` だけ述べると `bad-param`（黙って無視しない）。
- **行ごとの期間**: 行ごとの軸（`instant`/`interval`）を持つ入力があると、出力の各行がその組の期間を `_validFrom` / `_validTo`（**半開**: `_validTo` は成り立たなくなる最初の瞬間）に持ち、出力はそれを `interval` の軸として宣言する（取り込み時に再検証される）。組が一度も共存しなかった行は期間を述べず（両方 `null`）、`stats.time.pairsNeverCoexisted` と `provenance.warnings` に数える。相手が見つからなかった行は自分の期間を持つ。左がすでにこの 2 列を自分の軸にしていれば（前の結合の出力）書き直し、そうでなければ他人のデータなので `output-column-in-use`。
- **地理的定義は期間では運べない**（実測: `dev-notes/2026-11-19-spatiotemporal-1914.md` §3。Maddison の 1913 年のフランスは**現在の**フランスで、同じコード `FRA` に約 1.9 百万人のアルザス＝ロレーヌが入っている）。データセットは単位がどの国境で引かれているかを `provenance.geoBasis` に述べる（`IntMapData.declareGeoBasis(id, spec)`・取り込みの記録のみ。op の出力は入力から導く）:
  `{ borders:'fixed', year }`（全行がその年の国境）／`{ borders:'as-of-period' }`（各行が自分の期間の国境）。**組ごとに**検査し、固定年が相手の行の期間に入っていなければ**黙って許さず**数えて `provenance.warnings` に `geo-basis-mismatch`（組の数・全体・入力・基準・例）を残す。**述べていないことは一致ではない**: 片方だけが述べてもう片方の期間が分からなければ `geo-basis-unverified`。入力の基準が揃っていれば出力に引き継ぎ、揃っていなければ `mixed`。
  ⚠ 警告は結合を**止めない**（歴史家は現在国境の系列を当時の政体に結んで差を見たいことがある）。**止めずに、来歴に残す**。結合の結果を答えとして述べる側（Atlas）は `provenance.warnings` を読んで述べる。
- **この規則が適用されない演算**（1 つしか形を出さない・時間に意味を持たない）: `filter`・`clip`・`difference`・`buffer` などは第 1 入力の期間のまま。`union` は行ごとの軸のとき規則を適用せず `row-wise` と述べる。ラスターは §3.1。
- `KERNEL_VERSION` は `ops-14`（`scripts/gis-kernel-versions.mjs`）。

地域時刻を含む時刻軸は、Atlas の `data.table` などで使うデータセット宣言の `timeZone` に IANA タイムゾーンを指定できる。
オフセットなしの日時は、その宣言で一意に解釈できるときに限り絶対時点へ変換する。
夏時間で存在しない時刻や二度現れる時刻は、明示オフセットが必要になる。時刻軸のタイムゾーンは保存・復元する。

## 2. 処理 — `js/gis-ops.js` (`window.IntMapGisOps`)

**この層の存在理由は「出力が入力と同じ形で登録される」こと。**「5km バッファ」→「その中だけ」→
「区域ごとに数える」は、作り込んだ 1 本のパイプラインではなく**登録 3 回**である。

### 2.1 宣言を読むのは UI の仕事、持つのは op の仕事

`ops()` が返す宣言（`inputs` / `accepts` / `output` / `params[]`）**だけ**を読んで画面を作る。
`params[].input` が「その列名をどの入力から選ぶか」を、`requiredWhen` が条件つき必須を、
`needsGeodesy` が「`window.IntMapGeodesy` が無ければ走れない」ことを、`needsGeometry` が
「`window.IntMapGisGeometry`（§2.5）が要る」ことを**データとして**述べる。
⚠ UI 側に「buffer は半径を聞く」という手書きの一覧を作らない（#R725 と同じ方針）。

⚠ **一覧は `DECL` 1 つだけ。** `ops()` はかつて `ORDER = ['filter','buffer','clip','aggregate']` を
map していて、**`DECL` に足して `ORDER` に足し忘れた op は run() に答えるのに画面に出なかった**
——上の段落が禁じている手書きの一覧が、その段落の真下にあった。いまは `Object.keys(DECL)` で、
`run()` の dispatch も **op id を鍵にした表**（以前の if 連鎖は無条件の `else` で終わっていたので、
配線し忘れた op は黙って aggregate を走らせていた。今は `op-not-wired`）。

| op | 入力 | 受ける geometry | 出力 | 引数 |
|---|---|---|---|---|
| `filter` | 1 | 何でも | 入力と同じ | `where`（`{field, op, value}` の配列・全条件 AND） |
| `buffer` | 1 | **何でも** | `Polygon` | `radiusKm`（必須。**負＝内向き**、面のみ）・`steps` |
| `clip` | 2（対象・窓） | 何でも／`Polygon` | 対象と同じ | 無し |
| `intersect` | 2 | `Polygon`／`Polygon` | `Polygon` | 無し |
| `difference` | 2 | `Polygon`／`Polygon` | `Polygon` | 無し |
| `union` | 2 | `Polygon`／`Polygon` | `Polygon` | 無し |
| `dissolve` | 1 | `Polygon` | `Polygon` | `by`（列名。省略＝全部で 1 群） |
| `relate` | 2 | 何でも／何でも | 入力と同じ | `predicate`（`intersects`/`within`/`contains`/`disjoint`/`nearer-than`）・`maxKm` |
| `aggregate` | 2（面・相手） | `Polygon`／**何でも** | `Polygon` | `stat`（`count`/`sum`/`mean`/`min`/`max`/`areaWeightedMean`/`median`/`percentile`/`stdev`/`majority`）・`field`・`outName`・`quantity`・`weightBy`・`p`（§2.7・§2.10）・`when`/`at`/`from`/`to`/`ends`（§1.5.2） |
| `sample` | 2（点・**格子**） | `Point`／— | 入力と同じ | `band`・`method`（`nearest`/`bilinear`）・`outName` |
| `zonal` | 2（面・**格子**） | `Polygon`／— | `Polygon` | `band`・`stat`（`mean`/`sum`/`min`/`max`/`count`/`classes`）・`outName` |
| `rasterMask` | 1（**格子**） | — | **格子** | `band`・`op`・`value` |
| `rasterDiff` | 2（**格子**・**格子**） | — | **格子** | `band` |
| `timeWindow` | 1 | 何でも | 入力と同じ | `from`・`to`・`mode`（`overlaps`/`within`） |
| `join` | 2（対象・**表**） | 何でも／何でも | 対象と同じ | `leftField`・`rightField`（必須）・`fields`・`prefix`・`unmatched`・`duplicates`・`when`/`at`/`from`/`to`/`ends`（§1.5.2） |
| `compute` | 1 | 何でも | 入力と同じ | `outName`・`expr`（必須）・`replace` |
| `voronoi` | 2（地点・窓） | `Point`／`Polygon` | `Polygon` | 無し（§2.9） |
| `network` | 1（線） | `LineString` | `Point`（ノード）／`LineString`（辺・経路） | `analysis`・`weightField`・`capacityField`・`snapKm`・`nodesAt`・`from`／`to`・`k`・`output`・`maxSources`（§2.11） |
| `networkDisrupt` | 2（網・区域） | `LineString`／`Polygon` | `Point`／`LineString` | `weightField`・`capacityField`・`snapKm`・`from`／`to`・`output`・`maxSources`（§2.11） |
| `centroid` | 1 | 何でも | `Point` | 無し（球面の重心。面積・長さで重み付け。§2.5.6） |
| `pointOnSurface` | 1 | 何でも | `Point` | 無し（必ず面の内側・線の上に来る点。§2.5.6） |
| `convexHull` | 1 | 何でも | `Polygon` | `by`（列名。省略＝全部で 1 群。§2.5.6） |
| `simplify` | 1 | 何でも | 入力と同じ | `toleranceKm`（必須。§2.5.6） |
| `grid` | 1（範囲） | 何でも | `Polygon` | `shape`（`square`/`hexagon`）・`cellKm`（必須）・`clip`・`bbox`（§2.10） |
| `sample` | 2（点・**格子**） | `Point`／— | 入力と同じ | `band`・`method`・`outName` |
| `resample` | 2（**格子**・**格子**） | — | **格子** | `method`（必須）・`rule`（§1.4b） |
| `rasterCalc` | 2（**格子**・**格子**） | — | **格子** | `expr`（必須。`a`・`b` だけを名指す）・`bandA`・`bandB`・`outName`・`unit` |
| `mosaic` | 2（**格子**・**格子**） | — | **格子** | `overlap`・`method`（必須）・`band`・`rule` |
| `rasterize` | 1 | 何でも | **格子** | `width`・`height`（必須）・`field`・`stat`・`bbox` |
| `polygonize` | 1（**格子**） | — | `Polygon` | `band`・`outName` |
| `measure` | 1 | 何でも | 入力と同じ | `what`（`area`/`length`。必須）・`crs`・`surface`・`unit`・`tolerance`・`outName`（§2.4） |
| `validate` | 1 | 何でも | 入力と同じ | `prefix`（§5.9） |
| `repair` | 1 | 何でも | 入力と同じ | `winding`・`prefix`（§5.9） |
| `spatialJoin` | 2（対象・相手） | 何でも／何でも | 対象と同じ | `predicate`・`cardinality`（必須）・`maxKm`・`fields`・`prefix`・`unmatched`・`when`/`at`/`from`/`to`/`ends`（§1.5.2） |
| `nearestJoin` | 2（対象・相手） | 何でも／何でも | 対象と同じ | `maxKm`・`idField`・`fields`・`prefix`・`unmatched`・`when`/`at`/`from`/`to`/`ends`（§1.5.2） |
| `timeJoin` | 2（対象・時間軸を持つ相手） | 何でも／何でも | 対象と同じ | `relation`・`at`・`from`・`to`・`ends`・`cardinality`（必須）・`fields`・`prefix`・`unmatched`（§1.5） |
| `convert` | 1 | 何でも | 入力と同じ | `field`・`to`（必須）・`from`・`outName`・`replace`・`difference`（§3.2） |
| `coverage` | 1 | `Polygon` | 入力と同じ | `overlaps`・`gaps`・`edges`・`gapToleranceKm`・`edgeToleranceKm`・`limit`（§5.9.2） |
| `profile` | 2（面・相手） | `Polygon`／何でも | 入力と同じ | `band`・`field`・`quantity`・`reading`・`asOf`・`boundary`・`weightBy`・`total`・`outName`（§2.8） |
| `compareZones` | 2（面・面） | `Polygon`／`Polygon` | `Polygon` | `field`・`quantity`・`outName`（§2.8） |
| `reach` | 2（到達圏・相手） | `Polygon`／何でも | 入力と同じ | `profile` と同じ（§2.8） |

⚠ **この表の op の集合は `ops()` と同じでなければならない**——`tests/gis-foundation-refine-ops-checks.test.mjs` ⑧ が
`ops()` の id と表の行を突き合わせる（手書きの表は、#R783 の 4 op と今回の 5 op を 2 回とも載せ損ねた）。

⚠ **`kinds` が入力ごとの中身（vector / raster）を宣言し、既定は `vector`。** `accepts` が訊くのは
geometry で、格子はそれを持たない——この鍵が無ければ、**格子より前に書かれた 9 つの op が
`geometryType:null` の格子を受け取り**、`Mixed` として拒むか（`any` の枠では）在りもしない
`features()` を歩くかのどちらかだった。宣言と既定があるので、**9 つ全部が一度に**
`input-kind` で名前を付けて拒む。

⚠ **`zonal` の `classes` は分類の格子だけ。** 測定値の格子は `values-not-integer` で拒む——丸めれば
誰も定義していない区分を作ってしまう。行には `_gridAreaKm2` と `_valueAreaKm2` が付き、
**その差が答えの被覆**である（件数で報告すると「一部だけ」が原理的に見えない）。

⚠ **`join` が結ぶのは識別子であって数ではない（#R738）。** この層の他の比較は全部 `asNumber` を
通る——量を比べているからである。結合が比べるのは**符号**で、両者は**まさに問題になるセルで別の
答えを返す**: `"01100"`（札幌市中央区）と `"1100"` は 1 つの数で 2 つの場所である。だから比較は
セルの文字列（前後の空白を落としたもの）で、**一致した件数・しなかった件数・一致しなかった鍵の実例**を
**答えとして返す**——同じ市区町村コードを違う綴りで書いた 2 ファイルは、構造的には完璧で情報の無い
結合を作り、それを読者が見る方法は「何行が相手を見つけたか」を告げられることしか無い。
⚠ 同じ鍵が右側に 2 度あれば**拒む**（`duplicates:'first'` と述べれば通る）。黙って 1 つ選ぶことも、
黙って行を増やすことも、**読者が見ていないデータで行数が決まる**ことを意味する。
⚠ 列名がぶつかれば拒む（`prefix` が読者の答え）。上書きは画面に出ているデータを壊し、ここで改名すれば
**誰も知らない名前**を発明することになる。

⚠ **`compute` の式は解釈されるのであって評価されない（#R738）。** （Python を走らせる `compute.run`〔綴り `python`〕は
この op とは別物で、別の Worker〔`js/compute-sandbox.js`〕で隔離して実行する——`docs/SECURITY-ARCHITECTURE.md` §6。）`js/gis-expr.js` は自前の
トークナイザと再帰下降パーサで、**`eval` も `new Function` も使わない**。空は 0 ではなく**伝播**し
（`coalesce(x,0)` は読者が述べる）、先頭ゼロのセルは算術に入らず（規則は `IntMapData` に訊く。
§1.1）、0 除算は `null`、`'a' + 1` は連結ではなく `expr-type`。⚠ **式が名指す列はデータセットに
対して検査される**——`filter` の条件と同じ規則で、綴り違いは**null の列**ではなく拒否になる。

⚠ **`accepts:'any'` は「どんな形でも」であって「形が無くてもよい」ではない（#R738）。**
統計表は `geometry:null` の行として取り込まれ、`geometryType` はそれでも `null`・空の
データセットでも `null`・格子でも `null` ——1 つの欄が分けられない 3 つである。だから
`js/gis-datasets.js` が `withGeometry` を**測り**、**幾何カーネルか測地を要する op** は
`input-has-no-geometry` で拒む。そうでなければ buffer は全行を歩き、座標を 1 つも見つけず、
**空の面のレイヤーを登録する**——成功した処理・0 件の答え・入力に場所が無かったことを述べるものが
どこにも無い状態である。⚠ `filter`・`timeWindow`・`join`・`compute` はどちらも宣言しないので
**表の上で動き続ける**。それが表を取り込める理由そのものである。

⚠ **`timeWindow` が読むのはデータセットの宣言（§1.5）であって、ここで打ったの列名ではない。**
だから出来事の表・治世の表・GPS の軌跡に同じ op が効き、軸を宣言していないデータセットは
`time-not-declared` で拒まれる（推測で絞り込まない）。⚠ **軌跡に対しては「選ぶ」ではなく「切る」**
——「17 時台に通った区間」は線の一部であって、4,000 点のうち 1 点が入っているからといって
乗車まるごとを返すのは、誰も訊いていない問いへの答えである。**並行配列も一緒に切る**（切らなければ、
以降の時刻が全部ずれた軌跡になる——それは §1.5 が測っている不変条件そのもの）。

⚠ `relate` の `nearer-than` は**形そのものからの最短測地距離**で、測った値を `_distanceKm` に書く。
⚠ `aggregate` は「面に含まれる**点**」ではなく「その面に**重なるもの**」を数える。線が境界をまたげば
**両方の面に数えられる**——それが「重なる」の意味であって、区画分割は別の問いである（だから行に
`_areaKm2` が付く）。

### 2.2 拒否は文ではなくコード

`{ok:false, why, detail}` を返し、**9 言語の文面は呼び出し側**（`js/gis-panel.js` の `reasonText`）が
持つ。`js/geo-import.js` と同じ作法——decoder に UI の言語を持たせない。

⚠ **コードを足したら文も足す。** `tests/geo-gis-datasets-checks.test.mjs` (#R729) が、`js/gis-ops.js` ・
`js/gis-project.js` ・ `js/gis-core.js` ・ `js/gis-layers.js` ・ `js/gis-raster.js` が
**返しうるコードの集合**を構文から集め、
`js/gis-panel.js` が**文を持つコードの集合**と一致することを測る（`tests/file-import-checks.test.mjs` #R576 ⑩ と
同じ形）。片方だけ足すと赤くなる。

### 2.3 本当に拒む——もっともらしいものを描かない

いま断るのは、**その op がその入力では意味を持たないとき**だけである。

- **内向きバッファ（負の半径）は、内側を持つものにしか無い。** 点や線には縮める内側が無いので
  `inward-buffer-needs-area` で名指して断る。0 に丸めない。
- **重ね合わせの相手に面が無い**なら `no-overlay-polygons`、切り抜きの窓に面が無いなら
  `no-clip-polygons`。
- **古い入力（`stale`）は `input-stale` で断る**（§4.1）。消費すると、古さが「現行」と名乗る新しい
  レコードの中へ入ってしまう——**そこが、古さが見えなくなる唯一の場所**である。
- **幾何カーネルが届かなかったセッションでは `geometry-unavailable`。**
  ⚠ 「訊けなかった」と「0 件だった」を同じ答えにしない。

⚠ **かつてここにあった 3 つの拒否は、実装に置き換わった。** `buffer-needs-points`（線・面の
バッファが無かった）・`clip-window-not-convex`（S-H は凸窓でしか正しくない）・
`clip-window-crosses-antimeridian`（継ぎ目をどちら側と読むか推測できなかった）は、どれも
**engine が無かったときの正直な断り**であって、いまはどれも仕事である（§2.5）。
検査もそう移した：`tests/geo-gis-datasets-checks.test.mjs` #R729 ③ からこの 3 つが消え、
`tests/geo-gis-geometry-checks.test.mjs` #R732 ②③④ が**同じ入力が正しく計算されること**を測る。
**拒否が実装になった回に検査を消すだけにすると、それは見るのをやめた回になる。**

### 2.4 どの面で計算しているか（誤差はここから来る）

- **ブール演算も内包判定も平面** — 生の lng/lat 度（plate carrée）。
  - **日付変更線**: 隣り合う頂点の経度差が 180° を超えたら、それは継ぎ目である（この地図が読む
    どのデータにも、半周ぶんの長さを持つ**辺**は無い）。だから環は**ほどき**（unwrap）、両辺を
    **同じ 360° 窓へ揃え**、その平面で計算し、`IntMapGeodesy._splitPolyToWindows` で
    `[-180, 180]` に**戻す**——`diskFillPolys` が出す円盤が通っているのと同じ分割器。
  - **いまも断る唯一のもの**: ほどいたあと経度幅が 360° 以上になる環（極冠・全球環）。
    それは**どの円筒平面でも単純な環になれない**ので、断っているのはデータではなく平面のほうである。
- **面積は平面ではない** — `areaKm2` は球面過剰（Chamberlain–Duquette）、外側 ring を足し穴を引く。
  半径は `IntMapGeodesy._R_EARTH_KM`（アプリが持つ唯一の半径）。⚠ 度の平面で面積を測ると cos φ 分
  ——**緯度 60° で半分**——ずれる。そこはヨーロッパの大半である。
  - ⚠⚠⚠ **(#R774) 面積も、継ぎ目を跨いだ環は巻き直してから測る。** 上の内包判定は `alignTo` で
    ほどいてから測るのに、面積は辺を**書かれたまま**読んでいた。**実測**: 179°E→179°W × 0°–1° の
    未分割の帯が **4,426,211 km²**（同じ緯度の幅 2° の帯は 24,727 km²。**179 倍**）で、同じ多角形を
    `pointInPolygon` は幅 2° の帯として読んでいた——**ひとつの面に 2 つの読み方があり、読者はどちらにも
    出会えた**。⚠ `js/gis-crs.js` の `areaOn`（平面路）は同じ環を `plane-seam-crossed` で**拒んでいる**。
    答えていたのは測地路だけ。
  - ⚠ **極の読み方は 1 バイトも動いていない。** 辺を「短い方」へ正規化すると
    `IntMapGeodesy.diskFillPolys` が 89.9999° 線に沿って書く **360° の閉じ辺**が消え、面積は補集合に
    なる（実測 89°N の 500 km buffer が 785,022 km² ではなく 509,280,824 km²）。⇒ **見分けるのは辺**:
    **180° を超え 360° 未満**の辺は未分割の継ぎ目で、その環だけを `js/gis-geometry.js` の
    `unwrapRing`（この app の唯一の巻き直し）に通す。ちょうど 360° の辺は全幅の帯が意図して書いた
    閉じ辺なので触らない。⚠ これは**表現についての規則**であって事例ごとの特例ではない——この地図が
    読むどのデータにも半周より長い**辺**は無い（`SEAM_STEP` が同じことを述べている）。
- **距離は測地線** — `distanceKm` は点と点は haversine、点と線分は**問い合わせ点を中心にした
  局所の等距円筒面で「どの点が最も近いか」だけを選び、距離そのものは本物の測地線で測る**。
  投影は返す数に現れない。180°をまたぐ辺は継ぎ目で分けた場合と同じ線分を測る。
  `nearestJoin` と `nearer-than` も同じ距離を使う。

#### 2.4.1 ⚠⚠⚠ (#R764) 球はどこまで信用してよいのか — 推測ではなく実測

上の 3 行は**どの面で測るか**を述べており、正しい。述べていなかったのは**差の大きさ**で、
「500 km の圏はこの用途に十分か」「楕円体に替える価値はあるか」を決める材料が誰にも無かった。
⇒ `tests/geo-gis-measure-checks.test.mjs` (#R764) が **WGS-84 楕円体上の Vincenty 逆解法**（テストの
中に別途実装した、測る対象の外にある参照）と突き合わせて掃引する。緯度 7 点 × 距離 6 点 × 方位 4 点。
**結論から言えば、球面近似の相対誤差はどこでも 0.6 % を超えない。**

| 実測（球 6371.0088 km 対 WGS-84） | 値 |
|---|---|
| 相対誤差の範囲（全掃引） | **0.007 % 〜 0.56 %** |
| 最大が出る場所 | **赤道を南北**（0.561 %。極半径がいちばん小さいところ） |
| 最小が出る場所 | 緯度 15〜30° の斜め方向（0.007 %） |
| 10 km での差 | **100 m 未満**（都市の規模なら問題にならない） |

⚠ **誤差を決めるのは「どこで・どちら向きに」であって「どれだけ長いか」ではない**——同じ緯度・
同じ方位なら 1 km でも 1,000 km でも相対誤差は 0.1 ポイント以内に収まる。⚠ **ただし 5,000 km では
崩れる**（赤道・北向きで 0.561 % → 0.378 %）。長い経路は通過する緯度を平均するので、
**その場所の誤差ではなくなる**——近似が良くなったのではなく、別の量になったということ。

⚠ **この数はこのアプリが最適化した結果ではない。** 球と楕円体という 2 つの形の差そのもので、
半径・式・単位を取り違えない限り動かない。だから検査はこれを**上限としてではなく範囲として**
測る（差が小さすぎるときも落ちる——参照が実装と同じものになった合図）。

⚠ **極は別の主題**。緯度 ±89.5° を超える対はこの掃引に入れていない（§2.4 が全球環を断る理由と同じ
ところで、別の答えが要る）。

### 2.5 幾何カーネル — `js/gis-geometry.js` (`window.IntMapGisGeometry`)

boolean 演算は **`polygon-clipping`（Martinez–Rueda の sweep line）** に訊く。**このアプリが既に
持っている依存**で、`js/world-packs.js` と `js/cesium-vector-tiles.js` が同じように動的 import して
いる。**2 つ目の boolean engine をここに書くのは「同じ判断を 2 か所に持たせる」こと**で、しかも
出来の悪いほうになる。⚠ **読み込みは遅延**——重ね合わせを 1 度も走らせない読者は sweep line を
ダウンロードしない。

**バッファはオフセット曲線ではなく Minkowski 和である。** 半径 r のバッファの定義が「その形から
r 以内の点の集合」＝「その形と半径 r の円盤の Minkowski 和」なので、そのとおりに作る:
頂点ごとに**測地円盤**（`IntMapGeodesy._diskRing`。地図の `diskFillPolys` が描くのと同じ 1 本の周回）、
辺ごとに**帯**（辺の各点を、**その点自身の法線**の向きに r ずらした四辺形の列）、全部を union する。
union が自己交差を消し、円盤が継ぎ目を丸める。⚠ `@turf/buffer` を使わないのは、幾何エンジン（Turf 7 では `@turf/jsts`・272 kB）に届くことと、**オフセットを平面で
計算するので緯度 60° の「5 km」が 5 km ではない**ことの 2 つ。

- **辺がどの曲線かは、測る量ごとの規則（§2.4）をそのまま使う。** 線（LineString）の辺は**大円**——
  `lengthKm` が長さを測る曲線なので、道路の「何 km」と、その道路のバッファの芯は同じもの。面の環の辺は
  **経緯度の直線**——sweep line・`pointInGeometry`・述語が読む辺なので、外向きバッファの帯は本体の辺に
  ぴったり沿う（大円で帯を作ると、高緯度の長い辺では本体と帯のあいだに隙間ができる）。
- **長い辺は切る。** オフセット点を結ぶ弦がオフセット曲線から円盤と同じ幅 r·(1−cos(π/steps)) 以上離れる
  あいだ二分する（実測: 両端を辺の始点の方位で一緒にずらしていた以前の作りでは、極を越える
  [0,89]→[180,89] の 20 km バッファが 2,497 km²。正しくは 10,152 km²）。
- **極に手が届く区間は円盤で覆う。** オフセット曲線が極を越えるか折り返すところでは平面に帯を描けない
  ので、極が r の届く範囲にある区間は、円盤の間隔を同じ誤差に収まるまで詰めて並べる。
- **極を含む円盤は極冠として作る**——経度を 1 周する環を、**極そのもの（緯度 ±90）に沿う辺**で閉じる
  （§2.5.1 の帯・極冠の読み方）。両極を含む円盤は「世界 − 対蹠の円盤」。実測: 以前は `diskFillPolys` の
  切り分け済み・89.9999° に丸めた片を巻き直していて、89.9°N の 50 km バッファが 5,529 km²（π·50² = 7,854）、
  中心も極も外と判定された。⚠ **カーネルの答えは ±89.9999° に丸めない**（丸めは MapLibre のためのもので、
  地図側の `diskFillPolys` / `sanitizeFeatures` が引き続き行う）。
- **書き出す辺は経度 90° 以下に刻む。** sweep line は同一直線上の頂点を落とすので、極に沿う辺や幅 340° の帯の
  緯線は 1 本の長い辺で返ってくる。そのままだとカーネル自身の継ぎ目規則（隣り合う頂点の経度差 180° 超は継ぎ目）
  が逆向きに読む。辺の上に頂点を足すだけで、平面上の線は変わらない。
- 対蹠の 2 点を結ぶ辺は大円が 1 本に決まらないので `edge-antipodal` で断る。
- 多数の重なり合う片の union は、**連続した 16 片ずつの木**で行う（性能だけの選択で、答えは同じ集合）。
  実測: 2,000 頂点の環の 5 km バッファ（4,001 片）が一括 26.7 s・木 1.8 s。

⚠ **近似であることを述べる**: 頂点の円盤は弦で接するので、そこでは境界が真のバッファの内側に最大
r·(1−cos(π/steps))——既定の 64 で 5 km バッファなら 3 m——入る。曲がったオフセット（子午線のオフセットは
小円であって子午線ではない）に沿う弦は、同じ幅だけ**外側**に出うる。丸めずに `_bufferSteps` として行に書く。

#### 2.5.1 ⚠ 「答えは空だった」と「答えられなかった」は同じ null ではない（#R743）

カーネルの入口はどれも `null` を返していた。**交わらなかった 2 つの県も、クリッパが例外を投げた
ときも、環が世界を一周していたときも、同じ 1 つの `null`** で、このファイルのヘッダは
`clipper-unavailable` / `geometry-wraps-world` という**語で断ると書いていた**——その 2 つの綴りは
**リポジトリ全体でコメントの中にしか無かった**。名前で断ることになっている拒否が、名前を持って
いなかった。

読み手の側がそれをどう読んでいたか（実測・全 8 runner）: `js/gis-ops.js` は `null` を
「この行は答えに入らない」と読んで `continue` し、**`{ ok: true }` で一回り小さい答えを返して
いた**。述語 2 つはそれより悪い——`disjoint` は `!intersects` で、`intersects` は計算できないとき
`false` を返す。つまり**失敗が「この二つは離れている」と断言していた**。`contains` は
`!difference(b, a)` なので、**例外が「b は a に完全に含まれる」になった**。

いまは同じ演算に**読める形の扉**がある（`attempt`。plain な名前はその 1 行のラッパで、外から見た
挙動は 1 文字も変わらない）:

| 返り値 | 意味 |
|---|---|
| `{ ok: true, geometry: <G> }` / `{ ok: true, value: v }` | 計算できた |
| `{ ok: true, geometry: null }` | 計算できて、**答えが空だった** |
| `{ ok: false, why, detail }` | **計算できなかった**。`why` は `clipper-unavailable` / `clipper-failed` / `geometry-wraps-world` / `geodesy-unavailable` / `bad-radius` / `inward-buffer-needs-area` / `missing-geometry` / `no-comparable-parts` / `edge-antipodal` / `centroid-undefined` / `hull-not-in-hemisphere` / `geometry-empty` / `geometry-invalid` / `bad-tolerance`（後の 5 つは §2.5.6） |

⚠ **全周の緯線で述べた帯と極冠は「世界を一周する環」ではない**（カーネル版 `geom-3`）。経度がちょうど 1 周（360°）の辺を持ち
閉じた環——`box(-180, S, 180, N)` のように ±180° の子午線に沿う辺と全周の緯線で囲んだもの——は、[−180, 180] の平面での
姿がその地面そのものなので、**帯（または極冠）として**そこで計算する。以前は日付変更線の横断と読まれて幅 0 の帯に畳まれ、
交わり・切り抜きが**空の成功**を返していた。`geometry-wraps-world` で断るのは、展開後に 1 周より広い環と、極のまわりを回って
戻らない（**どちらの極かを述べない**）環だけ——どの円筒の平面にも単純な環を持たないので、形を推測せず名前で断る。
ふつうの環の答えは変わらない。

`js/gis-ops.js` 側の規則は 2 つで、**op ごとではなく 1 か所**にある（`makeGeoLedger` /
`withGeoStats`）:

- **一部が計算できなかった実行は、その件数と最初の理由を `stats` で述べる**（`geometryFailed` /
  `geometryWhy`）。`js/gis-panel.js` は op が何を測ったかを知らずに `stats` を印字するので、
  足した日から 9 言語すべての読者に届く。
- **何も計算できなかった実行は `geometry-failed` で拒む。**「0 件でした」と
  「0 件しか計算できませんでした」は読者に区別できず、**前者だけが読者のデータについての答え**である。

線の切り抜きだけは sweep line の仕事ではない（面しか取らない）。各線分を**窓の全環との交点で切り**、
**各片の中点が内側か**で採否を決める——凹んだ窓でも穴があっても正しい唯一の判定で、連続する交点の
あいだは丸ごと内か丸ごと外だから成り立つ。---

#### 2.5.2 ⚠ `union` は和集合であって、対ごとの結合ではない（#R743）

`union` は重ね合わせのループの 1 分岐で、**そのループは対のループだった**。B の窓のうち箱が
重なるものを候補源に訊き、対ごとに `GG.union([a, b])` を 1 行として出していた。ここから 2 つが
出荷されていた:

- **離れている入力では答えが空になる。** 触れていない 2 つの四角は対を作らないので、ループは
  1 行も出さず、op は**どちらの入力も現れないデータセット**を `ok:true` で返した。
- **重なっている入力では面積が壊れる。** 対ごとに a 全体と b 全体を出すので、同じ土地が対の数だけ
  数えられ、`_areaKm2` の総和は地球を何個も超えた。

和集合には**3 種類の部分**があり、どちらの入力のどの点もちょうど 1 つに属する:
**a ∩ b**（両方の表を持つ）・**a − B**（A の表）・**b − A**（B の表）。**離れている入力は特別扱いでは
なく、1 つ目が空の実行にすぎない**——これが「事例ではなく、その事例を生んだ構造を直す」の中身である。
行は `_overlaySide`（`both` / `a` / `b`）で自分がどれかを述べる。2 つのファイルから来た行が混ざった
表がそれを言わないなら読めないし、**列からは復元できない**（b − A の行は A の列が無く、それは空欄と
同じ見た目である）。

#### 2.5.3 ⚠ ふるいの余白は km で渡す——「度」にした瞬間に緯度で壊れる（#R743）

`nearer-than` は候補を箱で絞る。その余白は**呼び出し側が km を度に直して**渡していて、箱の判定は
その 1 つの数を**両方の軸**に当てていた。しかもそれを正しいと述べる註が付いていた——
「経度 1 度は緯度 1 度より短いので、緯度の度を両軸に使えば経度方向は過大に見積もる」。

⚠ **この文は逆で、ふるいは内側に誤っていた。** 経度 1 度が km で短いことは、d km を覆うのに
**より多くの度が要る**理由である。北緯 60° では経度 1 度は 55.66 km なので、80 km は**経度 1.437°・
緯度 0.719°**。両軸に渡されていたのは緯度のほうなので、**60°N で経度 1 度離れた 2 点（55.66 km、
80 km の問い合わせに十分入る）は、距離を測る前に落ちていた**。

⚠ **索引あり／なしの比較ではこれは見えない。** `tests/geo-gis-datasets-checks.test.mjs` #R735 ⑥ は索引経路と全件走査を突き合わせる
が、**どちらも同じ 1 つの関数を同じ数で呼ぶ**。1 つの誤った規則の 2 人の読み手が一致しても、
規則を測ったことにはならない。いまは `padBoxKm` が**箱の緯度から両軸の余白を導き**、その**箱**を
索引と走査の両方に渡す（規則も継ぎ目の判定も 1 つになる）。⚠ 余白が ±180 を越えるときは
**経度全域**にする——継ぎ目で止めるのは内側の誤りだからである。

### 2.5.4 ⚠⚠⚠ (#R764) 境界の画素をどう数えるか — 判断であって、既定の変更ではない

`zonal` は「画素の中心を含む区域がその画素を取る」で採否を決める。§2.5 の註がその判断を述べ、
理由も正しい——**分類コードを按分するのは無意味**で、点で測った量を按分するのは**誰も頼んでいない
内挿**である。どちらも「**値**を割る」話で、そこは動かない。

⚠ **決まっていなかったのは「面積」のほう。**「この流域の面積」「この区の平均標高」は画素の**地面**
から出るので、区域が画素を半分に切っているとき、**丸ごと数えても 0 と数えても答えではない**。
粗い格子に対する狭い流域・海岸線・小さい行政区では、その差が答えそのものになる。

| `boundary` | 何をするか |
|---|---|
| `center` | 中心が区域の中にあれば 1、無ければ 0。**既定。出荷前と 1 ビットも変わらない** |
| `allTouched` | 区域が触れた画素は丸ごと 1 |
| `fractional` | 画素の面積のうち区域に入っている割合（0〜1） |

日付変更線で分割した `MultiPolygon` や連続経度で表した構成面は、幾何カーネルが各環を解釈する。
統計は各面の候補画素の和集合を歩き、同じ画素を一度だけ採否・面積判定する。極を一周して囲む側が不明な環はエラーを返す。

⚠ **重みが効くのは「地面」についての統計だけ**——`areaKm2` / `valueAreaKm2` / `sumTimesAreaKm2` /
`mean` / 区分ごとの面積。`count` と `sum` は**画素を 1 つとして数える**（「観測値の合計」において、
読み取り値の 3 分の 2 は読み取り値ではない）。⚠ **区分の面積が重みを取るのは「分類を割る」ことでは
ない**——割られるのは面積で、その面積が属する区分は画素自身のものである。

⚠ **面積の規則は注入される。**「この多角形は何 km² か」は `js/gis-ops.js` が持っており、`zonal` は
それを**渡される**（`areaOf`）。渡されなければ `fractional` は `fraction-needs-area-rule` で断る
——**黙って `center` に落ちない**（別の問いに、完全に見える数で答えることになる）。
球の綴りをこの層にもう 1 つ作らないためで、規則は `.agents/rules/no-ad-hoc-hardcoding.md` §2-3。

⚠ **内側の画素に多角形の演算は走らない。** 打ち切りが訊くのは**隅ではなく境界**である——区域のどの辺も
この画素に近づかないなら、画素は境界とどこでも交わらず、1 つながりの矩形として境界の**片側**にまるごと在る。
どちら側かは中心が述べる。これは標本ではなく証明で、辺の外接矩形を 1 巡するだけで済む。**穴に特例は要らない**
——穴の環も辺の 1 つなので、それを抱えた画素は境界の問いに落ちて測られる。証明できないものだけが交差の道
（厳密）へ行く。
⚠ **4 隅と中心が内側であることは「画素は内側」の証明ではない。** 実測: 上から幅 0.2°・深さ 0.4° の切れ込みが
入った区域に対し、1°×1° の画素は 4 隅と中心が全部内側でありながら、真の重みは 0.9200039 だった。
**標本点を増やしても直らない**——有限個の探針に対しては、そのどれにも当たらない切れ込みを必ず作れる。
⚠ **逆向きも同じ**——画素より細い区域が真ん中を通り抜けうるので、隅だけで「外」とも決めない。
いまや隅は何も決めておらず、内側の画素は点の内外判定 1 回で済む（以前は 5 回）。

⚠ **使った規則は答えにも行にも載る**（`stats.boundary` と各行の `_boundary`）。行こそが後で結合・
書き出し・比較されるものなので、規則が「その場の表示」にしか無い数は、誰も検算できない。

#### 2.5.5 境界の上の点 — 述語は DE-9IM、割り当ては半開（カーネル版 `geom-4`）

境界の上の点には **2 つの問い**があり、カーネルは 2 つの規則で別々に答える。1 つの規則で両方に答えていた
とき（実測）: `box(0,0,10,10)` の**西辺**の点は `within`、**東辺**の点は `within` でなく、`intersects` は両方
「触れている」。辺だけを共有する `box(10,0,20,10)` は `disjoint` だった（sweep line は辺に面積を返さない）。

| 問い | 規則 | 誰が読むか |
|---|---|---|
| **述語** `intersects` / `disjoint` / `contains` / `within` | **DE-9IM（OGC）を閉集合で**: `intersects` ⇔ 閉包が 1 点でも共有する（辺・頂点で接するだけでも真）、`disjoint` = ¬`intersects`。`contains(a,b)` ⇔ b のどの点も a の外部に無く、**かつ** b の内部の点が少なくとも 1 つ a の内部にある。`within(a,b)` = `contains(b,a)` | `relate`・`aggregate`・`distanceKm`（接していれば 0 km） |
| **割り当て** `pointInGeometry` | **半開**: 境界上の点は、その点を**東へ無限小**（東へ動かすと水平な辺に沿うなら、続けて**北へ無限小**）動かした先を含む領域に属する。穴も同じ 1 つの規則（穴の東辺は多角形に、西辺は穴に属する） | `zonal`（`center`）・`rasterize`・`voronoi`・点と線の切り抜き |

- **述語は境界を名指して探す**（`locate`）。境界上の点は、そこを通る辺が近傍を扇形に切るので、各扇形を
  最寄りの他の辺までの距離の半分で探針する——全部が内なら内部、一部なら境界、無ければ外部。だから
  **球に無い辺は境界ではない**: 帯（−180→180 で述べた全周）の 2 本の子午線の辺、±180 で切られた 1 つの形の
  2 つの半分の継ぎ目、極冠の極に沿う辺。線については、線分を各辺との交点・接点・共線区間の端で切り、
  区間ごとに内・外・境界上を決める（共線区間は重なり自体から分かり、計算した中点を許容幅で測り直さない）。
- ⚠ **点が境界上なら `within` は偽**、外から接する多角形は含まれず、境界に沿うだけの線も含まれない
  （内部が相手の内部と交わらない）。⚠ **面積を持たない容器（点・線）の `contains` は偽のまま**（線が自分の
  頂点を含むかは、ここでは答えない）。
- **割り当てを閉じた規則にしない理由**: 読み手が**区分**を要する。`zonal` は「どの画素も二度数えない」と述べ、
  隣り合う 2 区域の共有辺上の画素中心、穴とそれを埋める島、±180 で切られた 2 つの半分（窓は点に揃えるので
  180 と −180 は同じ側に落ちる）——どれも**ちょうど 1 つ**に属する。閉じた規則なら両方に数える。
- **極**: 平面では極は緯度 ±90 の**線**なので、素の交差判定では何も極を含めない。割り当ては極の点を
  **赤道側へ無限小**動かして読む——極冠は極を含み、極を囲む扇形の並びでは自分の経度の 1 枚だけが含む。
  述語は極の近傍を経度に沿って読む（環が極に頂点を持つ経度で区切り、区間ごとに 1 経度を訊く）。
- ⚠ **`aggregate` の member の数え方が変わる**: `aggregate` は member を `intersects` で決めるので、区域と
  **辺だけを共有する**面も member になる（重みは 0）。区域が区分を成すデータで「重なるもの」だけを数えたい
  読み手には、内部どうしの交わりという別の問いが要る。

#### 2.5.6 形が自分について持つ量 — `bbox` / `centroid` / `pointOnSurface` / `convexHull` / `simplify`

カーネルに無かったので、`js/` の読み手がそれぞれ自前で書いていた（実測: 外接矩形およそ 15・重心 6・
Douglas–Peucker 3。ほぼ全部が生の度で、±180 を跨ぐ形の箱は全世界、フィジーの重心は大西洋）。どれも
`attempt` に読める形の扉があり、素の名前は値か `null` を返す。継ぎ目と極の規則はカーネルのもの。

| 扉 | 答え | 断るとき |
|---|---|---|
| `bbox(g)` | `[w, s, e, n]`。経度は**全部を含む最小の弧**（円周上の最大の隙間の補集合。各部分はほどいてから測る）。日付変更線を跨げば **w > e**（RFC 7946 §5.2）。`[-180, s, 180, n]` は本当に 1 周するとき（帯・極冠・極を囲む形）だけ。範囲は**頂点の**もの（辺は経緯度の直線、§2.4） | `missing-geometry` / 空なら `null` |
| `centroid(g)` | **球面上**で、存在する最高次元で: 面は面積で重み付けた単位ベクトルの平均（カーネルの平面＝経緯度の直線の辺が囲む領域、dA = cos φ dλ dφ を Green の定理で辺ごとに閉じた形で積分。穴は引く）、線は大円の辺の長さで重み付け（弧 a→b の寄与は (a+b)·tan(θ/2)）、点は単位ベクトルの平均。球へ戻した点 | ベクトルが打ち消す（対蹠の 2 点・赤道に対称な帯）: `centroid-undefined`。空: `geometry-empty`。対蹠の辺: `edge-antipodal` |
| `pointOnSurface(g)` | **必ず形の中にある点**。面は面積最大の部分を走査線で切り、内側の最も広い区間の中点——返す前に `pointInGeometry` で**確かめる**（C 字・穴・継ぎ目・極冠でも）。線は内側の頂点のうち重心に最も近いもの（2 点の線なら端点）。点は重心に最も近い member | `geometry-empty` |
| `convexHull(g)` | **球面の凸包**（単位ベクトルの錐の凸包）。辺は大円で、経緯度の弦として書くときは弧から半弧長の 0.56 %（球と楕円体の差、§2.4.1・`js/gis-voronoi.js` の `SPHERE_REL_ERR`）以内になるまで刻む。極を囲めば極に沿って閉じる。1 点なら Point、1 本の大円の半周未満に並ぶなら両端の LineString | 開いた半球に収まらない（Gordan の定理により凸包が無い）: `hull-not-in-hemisphere` |
| `simplify(g, toleranceKm)` | 線と環ごとの Douglas–Peucker で、許容は **km**（点と弦の距離は `pointToSegmentKm` の測地線）。位置は動かさず、元の位置を残す。環は少なくとも 4 位置。`{ geometry, toleranceKm, positionsBefore, positionsAfter, ringsBackedOff, topology: 'per-feature' }` | 入力が不正: `geometry-invalid`。許容が数でない・負: `bad-tolerance` |

- ⚠ **`simplify` の答えは必ず `validate()` を通る**（§5.9 の 3 段すべて）。自己交差・外環から出た穴・重なった
  パートは、その環（またはパート）だけを許容の半分でやり直し、必要なら元の位置まで戻す。戻した環の数が
  `ringsBackedOff`。
- ⚠ **`simplify` は地物ごと**（`topology: 'per-feature'`）。隣り合う 2 つの区域を別々に単純化すると、共有辺の
  上でそれぞれ別の頂点が残り、共有辺は 1 本でなくなる（細い隙間と重なりができる）。共有辺を保つには被覆全体を
  一度に扱う必要があり、この扉はそれを取らない。
- `bbox` / `centroid` / `pointOnSurface` / `convexHull` は位置と単位ベクトルの算術だけなので別スレッドへ運べる
  （`needs: []`）。`simplify` は km をアプリの半径で測るので `geodesy` を要する。

### 2.6 対の数え上げと、止められること（#R735）

**索引 — `js/gis-index.js` (`window.IntMapGisIndex`)。** `aggregate`・`relate`・`clip`・重ね合わせはかつて
「面をループ × 相手をループ」で、外接矩形は**定数を下げるだけ**だった（ファイル自身がそう書いていた）。
一様格子が対の数え上げそのものを止める。実測 40,000 × 1,000 で **756 ms → build 79 ms + query 3 ms**。

- **セルの大きさはデータから導く**（定数で決め打ちしない）。
- ⚠ **不変条件は偽陰性ゼロ。** 落として速くする仕組みなので、落としてはならないものを落とすと
  **集計が静かに少ない数を答える**。子午線をまたぐ箱・世界を覆う箱・箱を持たないものは
  「どの問い合わせにも出す」箱に入れ、その件数は `stats().oversize` で**外から見える**
  （1 セルに全件入っている索引は、外から見ると動いている索引とまったく同じ振る舞いをする）。
- **索引が無くても答えは同じ**（遅いだけ）。`tests/geo-gis-datasets-checks.test.mjs (#R735)…` ⑥ は**索引を外した同じ run** と突き合わせる
  ——取りこぼしは「間違った答え」ではなく「少し小さい数」なので、それ以外では捕まらない。

**⚠ 「索引が在る」は「どの計算を省けたか」ではない。** 1 セルに全件入った索引は、外から見ると
働いている索引と同じ振る舞いをする。だから `stats()` が**仕事そのもの**を述べる:

| 欄 | 何 |
|---|---|
| `kind` / `levels` | どちらの索引が答えたか（`grid` ＝一様格子・`tiered` ＝セルを倍々にした階層）と、各段の形 |
| `buildMs` / `queries` / `queryMs` | 建てるのに掛かった時間・訊かれた回数・その合計時間 |
| `candidates` / `delivered` | 索引が渡した候補と、**呼び出し元の厳密な判定が残した数**＝実際に幾何を見た回数 |
| `scanned` / `candidateRatio` | 索引が無ければ同じ問い合わせが見たはず数（件数 × 回数）と、その比 |
| `scans` / `stopped` | 使える問い合わせ矩形が無くて全走査になった回数・呼び出し元が途中で打ち切った回数 |
| `oversize` / `oversizeRatio` / `retained` | `always` に入った件数とその割合・索引が抱えている構造（`bytesApprox` は推定値で、そう名乗る） |

- ⚠ **数える場所は 1 つ。** `delivered` が決まるのは呼び出し元の述語なので、**その述語を索引に渡す**
  （`queryEach(ix, box, fn, {test})`）。呼び出し元が自分で数えれば同じ数の実装が 2 つになる。
  `test` を渡さなければ `delivered` は `candidates` と等しい（渡したものは全部見られた）。
  ⚠ `test` は**索引の中に boxesMeet を写す**ことではない——判定は呼び出し元のもので、呼ばれるだけ。
- **`kind:'auto'` は測って選ぶ。** 建てる前に「一様格子なら `always` に入る件数」を O(n) で数え、
  その割合が `AUTO_OVERSIZE_RATIO`（0.05。由来と失効条件は定数の隣）を超えたら階層にする。
  ⚠ **手で「このデータは大きい図形が多い」と書かない**——割合は実データから出る。
- ⚠ **既定は今も `grid`** で、候補の集合も順序も #R819 の前と同じ。`kind` を変えるのは呼び出し元の
  明示だけである（黙って別の候補集合を返す索引は、保存したレシピを記録に無いエンジンで再生する）。
  `js/gis-ops.js` は `auto` で建て、建てられなければ既定へ落ちる。
- ⚠ **偽陰性ゼロは実装ごとではなく種別ごとの約束**で、`tests/gis-index-checks` は**各種別を
  索引無しの走査と**突き合わせる（索引どうしを比べると、両方が同じだけ間違っていれば緑になる）。

**中止と進捗 — `run(step, {signal, onProgress})`（対で走る 5 つの op）。** ⚠ **同期のループは中止できない**、これは UI の
制約ではない。`run()` は前から `async` だったが、中の走者は 1 本の切れないループで、
40,000 面の集計はその間ずっと単一スレッドを握る——地図が止まり、進捗は描けず、
`AbortSignal` は**立てることすらできない**（立てるコードがループが手放すまで走らないので）。
その上に中止ボタンを出すのは、効果のない操作を出すことである。

- ⚠ **刻みの単位は件数ではなく時間。** 「1,000 面ごと」はあるデータでは 3 ms、別のデータでは 40 秒。
  意味があるのは**スレッドを握っていた長さ**で、60 Hz の 1 フレームがレンダラの要求である。
  だから経過ミリ秒で譲り、データセットごとに調整する数が存在しない。
- ⚠ **これは Worker ではない。** この層が呼ぶカーネル（sweep-line・レジストリ・測地）は全部この
  スレッドに居るので、ループだけ移せば呼び出しは全部置いていかれる。Worker が足すのは**並列性**で、
  これが足したのは**読者に応えるスレッド**——足りていなかったのは「止められる」の側だった（§6）。

### 2.7 ⚠⚠⚠ 「面積で重み付ける」には面積が 2 つある — `aggregate` の重み基準

`aggregate` の `areaWeightedMean` が重みにしていたのは、**その地物自身の全体の面積**だった。
区域に 1 km² しかかかっていない 100 km² の地物も、100 km² ぶんの重みで効いていた。実測:
値 10・全体 100 km²・区域内 1 km² の地物と、値 100・全体 1 km²・全部が区域内の地物で、
答えは **10.89**——**この区域の地面の上での平均は 55** である。

⇒ **これは訂正ではなく基準である。**「区域にかかった事業所を、その規模で重み付けて」は
地物自身の広がりで重み付けるのが**正しい問い**なので、`weightBy` という引数で読者が選ぶ。

| `weightBy` | 重み | 何に答えるか |
|---|---|---|
| `memberArea`（**既定・従来どおり**） | 地物自身の地面 | 区域に触れた地物を、その規模で重み付けた平均 |
| `intersectionArea` | **区域との交差の地面** | この区域内の面積加重平均 |

- ⚠ **既定を動かさない。** 黙って切り替えれば、読者が選んだ名前の下で数が変わる（`mean` と
  `areaWeightedMean` を取り違えさせない、という 1 段上の拒否と同じ理由）。既存の呼びは 1 ビットも
  変わらない。
- ⚠ **`areaWeightedMean` 以外に付けたら拒む**（無視しない）。`mean` に「区域内の面積で」と書くのは
  読者が選んでいない算術の要求で、素の平均を返せば**読者の指示の下で別の数を渡す**ことになる。
- ⚠ **「重なるか」と「どれだけ寄与するか」は別々に訊く。** 所属は述語（`intersects`）、重みは
  交差の面積。区域を横切る線も中の点も**member であって地面を持たない**ので、数えられて重みは 0；
  辺だけを共有する隣の面は**そもそも member ではない**（面どうしの交差は空）。所属を交差から導くと
  前者が黙って落ち、重みを述語から導くと線が全体の面積を持つ。
- ⚠ **測れなかった対は「区域の外」ではない。** 切り取りが例外を投げた対は台帳に載り、読者が割る
  総量の中で「外」にならない。
- **行に載る**: `_weightBy`（どちらの面積だったか）・`_weightKm2`（重みの総量）・`_statNoWeight`
  （member だが地面を持たない件数）・`_statSkipped`（値が読めなかった件数。**前者とは別の欄**——
  読者がやれることが違う）。レシピと `stats.aggregation` には `weightBasis` が残る。

### 2.8 同じ条件で比べられる形にする 3 つ — `profile` / `compareZones` / `reach`

この 3 つは**新しい幾何も新しい算術も持たない**。持っているのは「同じ区域・同じ条件で走らせ、
比べられる形で返す」という段取りだけで、中で走るのは `zonal` / `aggregate` / 交差そのものである。
⚠ **足すべきだったのは演算ではなかった**——単発の結果は既に出せていて、出せていなかったのは
**その結果どうしを並べてよいと言えること**だった。

#### `profile(2: Polygon, any)` — 1 つの区域を、出典をまたいで評価する

入力 1 は**地物でも格子でもよい**（`kinds` が `any`）。答えた側が行に載る。足しているのは 3 つ:

1. **算術を量から選ぶ。** `reading` は `total` / `typical` / `composition` / `presence` の 4 語で、
   これは**知りたいこと**であって計算方法ではない。どの算術になるかは列が述べた `quantity` を
   `js/gis-units.js` に訊いて決まる（密度の「合計」は面積分へ、分類は決して平均されない）。
   ⚠ **主題ごとの分岐は 1 つも無い**——「人口ならこう」と書けば、次のデータで同じ誤りが出る。
2. **条件を値の隣に置く。** `<outName>_source` / `_method` / `_time` / `_quantityFrom`、
   `asOf` を述べたときは `_asOf` / `_timeMatch`。**後で結合・書き出し・比較されるのは行**なので、
   その場の表示にしか無い条件は誰も検算できない（`_boundary` が既に立てている論と同じ）。
3. **答えられないときは、値の列を作らずに理由を書く**（`<outName>_why`）。
   ⚠ **null の列は「そこには何も無かった」と読まれる。** 「訊けなかった」と「無かった」に
   同じ形を与えない。

⚠ `asOf` は**上流が述べた時点と比較されるだけで、データに書き込まれない**
（`.agents/rules/historical-verification.md` §2-3。上流が述べていない日付をコードが代入しない）。
⚠ 同じ区域に別の出典で**もう一度訊いて群を作る**。列は `outName` で前置されるので、2 つ目の出典が
1 つ目を上書きすることはできない（`output-column-in-use`）。

#### `compareZones(2: Polygon, Polygon)` — 区域区分が動いているときに、何を同じ対象と見るか

年で絞れば済むのは区分が動いていないときだけである。返るのは 1 つのデータセットの行として:

| 行 | 何を述べているか |
|---|---|
| `_compare: "match"` | 両側の交差。`_compareA` / `_compareB` が**両方の身元**、`_areaKm2`、`_compareShareOfA` / `_compareShareOfB` が双方から見た割合 |
| `_compare: "unmatched-a"` / `"unmatched-b"` | 片方にしか地面が無いところ＝**比べられない部分** |

`field` を名指すと面積の割合で按分するが、**その量について按分が意味を持つときだけ**である
（人口はできる。密度・割合・分類はできない）。按分したときは仮定が行に載り
（`_compareApportionBy` / `_compareApportionAssumption: "uniform-within-source-unit"`）、
しなかったときは**しなかった理由**が載る（`_compareApportionWhy`）。

⚠ **判定を返さない。** 「分割」「併合」「同一」はどれも閾値であり、閾値は読者の主張であって
この層が持てるものではない。割合は渡すので、論はそこから読者が立てる。
⚠ **時点は述べられていれば運び、述べられていなければ「述べられていない」と載る。**
片方の日付をもう片方に代入しない。
⚠ それぞれの側が本当に分割になっているかは §5.9.2 の `coverage` が測り、条件は `report`——
**重複は誤りではない**。係争・重複・記録の継ぎ目を、機械は分けられない。

#### `reach(2: Polygon, any)` — 到達圏を、他のデータと同じ土俵に乗せる

入力 0 は**既にある到達圏**（道路ネットワークの isochrone・サービス圏）。評価は `profile` と
**列ごとに同一**で、同じ条件で走る——そうでなければ答えは比較できない。
足しているのは到達圏どうしが**共有している地面**だけ:
`_reachOverlapKm2` / `_reachExclusiveKm2` / `_reachOf`、そして `stats.reach.sumDoubleCounts`。

⚠ **足し上げると同じ人を二度数える。** 重なりは禁じるものではない（到達圏は重なるのが普通）。
禁じる代わりに**測って、行に載せて、声に出して言う**——言わない表は、読者に**見えない誤り**を
渡すことになる。

### 2.9 最寄り圏と、いちばん遠い場所 — `voronoi`（`js/gis-voronoi.js` `window.IntMapGisVoronoi`）

「どこにとっても、いちばん近い○○はどれか」と、その一番鋭い帰結「**どの○○からもいちばん遠い場所は
どこか**」（駅・空港・病院・観測所……）。`nearestJoin` は**既に行を持つもの**についてこれに答える。
答えていなかったのは**地面**——誰も行を持っていない場所で、いちばん遠い場所は必ずそこにある。

`voronoi(2: Point 地点, Polygon 窓)` は窓の地面を「どの地点が最も近いか」で分け、地点ごとに 1 行を返す:
地点の列そのまま ＋ `_siteRow`（入力 0 の何行目か）・`_areaKm2`・`_farthestKm`／`_farthestLng`／
`_farthestLat`（その圏の中で最寄りの地点から最も遠い点と、その距離）。`stats` は窓全体の答え
`farthestKm`／`farthestLng`／`farthestLat`／`farthestRow` と、**それより遠い場所は窓の中に無い**ことの
証明 `farthestBoundKm`、境界の描画許容の最大 `borderToleranceKm` を述べる。

- **図は球面である。** 圏は大円距離で最も近い地点の領域（二等分大円で囲まれた半球の交わり）。経緯度の
  平面で描いた図は、札幌と那覇の境界を両者から等距離でない場所に引く（§2.4 の cos φ と同じ誤差）うえ、
  日付変更線と極では答えを持たない。球面ではどちらも特別な場合ではない。
- **窓の外の地点も圏を決める。** 国境の向こうの空港は国境沿いの土地にとっての最寄りで、落とせばその土地を
  遠い地点に渡すことになる。窓に届かない地点は `sitesOutsideWindow` と数えられる（行は作らない）。
- **近傍は凸包から、座標は真の位置から。** 球面上の点の Delaunay 三角形分割はその 3 次元凸包そのもので、
  辺が「境界を共有する組」を名指す（条件つきリストで期待 O(n log n)・種つきの順序なので再生しても同じ）。
  圏は候補の二等分面で**真の位置**のまま切り出すので、凸包は候補を挙げるだけで座標を決めない。
- ⚠ **共円の地点はふつうのデータである。** 経緯度の長方形の 4 隅は中央の子午線について対称なので球面上の
  1 つの円に乗る——格子状の観測網はこれで満ちている。凸包だけを 1e-9 rad（6.4 mm）横にずらした位置で建て、
  候補に 2 環近傍を足す（ずらしで反転し得る辺は 2 環の組）。それでも面と同一平面に残った地点は落とさず、
  その面のまわりの地点と互いに候補にする（`hullOrphans`）。4 地点以下は全組（`neighbours: all-pairs`）。
- **八分円から切り出す。** 半球から切り始めると 2 枚目の面で月形になり、その 2 頂点は対蹠——180° の辺には
  短い方の弧が無い。八分円は 90° の辺の球面三角形で、切っても中に留まり、8 枚で球を敷き詰める。だから
  地点 1 つ（全球）・2 つ（半球）・極を含む圏に別の枝が要らない。片は子午線 0°/±90°/180° と赤道の間にあり、
  **日付変更線をまたがず、極は片の角**になる。窓で切ってから経度の半分ごとに結合し、0°/180° をまたいで
  結合する（**極を含む圏だけは結合しない**——結合すると世界幅の環になり `geometry-wraps-world` で断られる
  ので、2 つの部分の MultiPolygon として運ぶ。同じ地面である）。
- ⚠ **境界は両側から同じ規則で描く。** 頂点は「そこから出る辺の許容」を持ち、新しい辺はそれを作った面の
  許容を持つ。許容は 2 地点の組の性質なので、隣り合う圏は同じ折れ線を共有する。実測（日本の窓・300 地点）:
  頂点ごとに 1 つの許容で描いていた最初の版は圏の面積の和が窓より **158 km²** 少なかった（隙間）。組の許容に
  してから相対差は **3×10⁻¹⁵**。
- **2 つの許容はつまみではなく球の誤差である。** 球と WGS-84 の差は最大 0.56 %（§2.4.1）。球で求めた二等分線は
  楕円体のものからその分だけ離れているので、⑴ 大円の辺は経緯度の直線との差が**2 地点の半距離の 0.56 %**以内に
  なるまで分割し、⑵ いちばん遠い場所は**見つけた距離の 0.56 %**以内まで探す。それより細かくするのは、この面が
  持たない精度である。⚠ だから引数は無い。
- **いちばん遠い場所は標本ではなく探索で求める。** 測るのは f(x)＝x から**最寄りの地点**までの距離で、
  圏の地点と、その圏が境界を共有する地点（Voronoi の隣）の最小を取る。真の圏の中では f は地点からの距離で、
  それは対蹠点以外に極大を持たないので、最大は境界上にある。経緯度の直線の辺（両端で f1・f2、道のり ≤ S）の
  上で (f1 + f2 + S)/2 より遠い点は無い（f は 1-Lipschitz 関数の最小なので 1-Lipschitz）。S は辺の最も赤道寄りの
  緯度での計量で上から抑える。この上界が最良値を許容より超える辺だけを二分する（分枝限定）。
  ⚠ **描いた境界は真の境界ではない**（描画許容のぶん離れる）ので、3 つの圏が会う頂点が描画の内側に入り得る——
  そこでは f が極大を持つ。その値は隣の描いた境界より描画許容ぶんしか大きくないので、上界にそれを足す。
  最初の版は圏の地点だけまでの距離を測っていて、日本の窓の答え 205.27 km の点は実際には隣の地点から
  205.19 km だった（境界の帯の中の点）。いまの `_farthestKm` はその点で f が**実際に取る**値、
  `farthestBoundKm` は上界——**2 つの間に真の答えがある**。対蹠点を含む圏では対蹠点も候補で、上界は πR。
- ⚠ **地面が欠けたら上界を主張しない。** 圏を作れなかった・窓で切れなかった・測れなかった・結合できなかった地面が
  1 つでもあれば、`farthestBoundKm` は `null`（`farthestBoundWhy: regions-not-computed`）で、記録の `coverage` は
  `partial`。見つけたいちばん遠い場所は、行の組み立てより**先に**全圏から畳むので、結合に失敗した行の点も答えに残る。
  最初の版は行を捨てたあとで畳んでいて、いちばん遠い場所がその圏にあると、小さい答えを「証明つき」で返していた。
- ⚠ **面積で照合する**（カーネル版 `ops-10`）。圏は球を敷き詰めるので、各窓が受け取った片の平面面積の和は窓の面積に等しい
  はず（許容 1e-9。無作為 60 回の最大の差は 7.6×10⁻¹⁵）。足りなければ欠けを `geometryFailed`（段 `window-coverage`・窓と受け取った面積）として記録に
  述べ、`coverage` を `partial` にして上界 `farthestBoundKm` を主張しない（何も計算できなければ断る）。以前は全経度の窓（`box(-180,…,180,…)`）で「圏 0・いちばん遠い場所なし」を黙って返していた。
- 同じ位置の 2 行は 1 地点で、圏は**小さい行番号**に行く（`nearestJoin` の同点と同じ規則）。他の行は空の圏を
  持たず `coincidentRows` で数える——空の圏は「誰にとっても最寄りではない」と読まれる。MultiPoint の行は
  1 つの身元を持つ複数の地点で、圏はそれらの和、いちばん遠い場所は各部分から**その部分の位置まで**で測る。

| 実測（Node・このリポジトリの検査） | 値 |
|---|---|
| 日本の窓 128–142°E × 30–42°N・地点 300 | 圏の面積の和と窓の相対差 3×10⁻¹⁵／いちばん遠い場所 205.19 km（上界 207.19 km・描画許容の最大 1.27 km）。0.05° の格子で総当たりした最大 204.08 km より遠い点を見つけている |
| 全球（窓は東西の半球 2 枚）・地点 400 | 面積の和は 510,065,881 km²（窓と 1.5×10⁻¹² の差）。無作為な 3,000 点の所属を総当たりと照合し、外れはすべて上の描画許容の帯の中 |
| 全球 20,000 地点・日本の窓 | 3〜5 秒（凸包・圏・窓での切り出し・結合・探索の全部。描画のフレームごとに譲るので中止できる） |

---

---

### 2.10 格子を作り、区域の値の分布を述べる — `grid` と `aggregate` の統計

**格子は 1 つの op で作り、数えるのは既存の `aggregate` である。** `grid` → `aggregate(count)` が
六角形の集計（hexbin）・方眼の集計（fishnet）で、そのための専用の op は作らない（数える規則が 2 本になる）。

- **セルは地面の上で同じ面積。** 度の刻みを固定すると高緯度ほどセルが縮む——それを黙って配ると、
  同じ件数が北では「密」に見える。正方形は高さ一定の緯度帯ごとに、その帯で面積が `cellKm²` になる
  経度幅を取る。六角形は範囲の中央の緯度を標準緯線にした正積円筒図法の上の正六角形で、隣どうしは
  頂点をビット単位で共有する。どのセルも `_areaKm2`（実測）・`_gridId`・`_gridRow`・`_gridCol` を持ち、
  切り取られたセルは `_gridFullKm2` に切る前の面積を持つ（実測: 0° と 60°N で `cellKm²` との差 1e-9 未満）。
- **範囲は入力の `bbox`（§2.5.6）。** 180° の両側にあるデータは 359° 幅ではなく短い向きの範囲になる。
  入力が面なら既定でその形に切る（`clip`）。点や線なら切らず、`stats` がそう述べる。
- **数が多すぎるときは作る前に断る**（`grid-too-many-cells`。入力に触れうるセルだけを数え、算術を返す）。
  予算は `js/gis-worker.js` が述べる最大の受け渡し量で、1 セルの費用はこの実装の実測値（失効条件はコードの註）。

**`aggregate` の統計は `count` / `sum` / `mean` / `min` / `max` / `areaWeightedMean` / `median` / `percentile` /
`stdev` / `majority`。** `percentile` は `p`（0〜100）を取り、Hyndman & Fan の第 7 法（R・NumPy の既定）。
`stdev` は標本標準偏差（n−1）で、値が 1 つの区域は 0 ではなく `null`。`majority`（最頻値）は値を**同一性**で
数え（`"01100"` と `"1100"` は別）、同数なら入力 1 の行順で先に現れた値で、`_majorityCount` / `_majorityTies` を
行に載せる。⚠ **使ってよいかは `js/gis-units.js` が決める**（§3.3）: 区分の中央値・標準偏差は拒まれ、
測定値の最頻値も拒まれ、密度の中央値は許される。

⚠ **区域の member は「地面を共有するもの」。** `geom-4` の `intersects` は閉じた集合で答える（§2.5.5）ので、
辺だけを共有する隣の区画も true になる。`aggregate` は面どうしのときだけ交差の中身を訊き、隣の区画を
区域の件数に入れない（`geom-3` までの member の規則のまま）。点と線は閉じた集合で、境界をまたぐ線は両側に
数えられる。⚠ `relate` と `spatialJoin` の `intersects` は読者が選ぶ述語なので OGC のまま——辺で接する区画も結ばれる。

### 2.11 つながりとしての網 — `network` / `networkDisrupt`（`js/gis-network.js` `window.IntMapGisNetwork`）

経路探索は「A から B へ」に答える。港湾・鉄道・道路・電力網・海底ケーブル・航空路線・サプライチェーンに
訊くのは別の問いで、**「これが止まったら何がつながらなくなるか」**——距離ではなく**つながり**の問いである。
線のデータセットを**グラフ**として読む: ノードは線が出会う所、辺は線、費用と容量は**読者が名指した列**。

| op | 入力 | 答え |
|---|---|---|
| `network` `analysis:'centrality'` | 線 | ノードごとに `_degree`・`_harmonic`（調和近接）・`_betweenness`（Brandes。同じ費用の最短路は等分）・`_component`。`output:'edges'` で辺の媒介（＝どの航路が最も多くを運ぶか） |
| `network` `analysis:'maxflow'` + `from`/`to` | 線 | 通せる最大量 `stats.maxFlow`・各辺の `_flow`／`_utilisation`・**ボトルネック＝最小カット**（`_inCut`・`stats.cutCapacity`・`stats.bottleneckRows`） |
| `network` `analysis:'alternatives'` + `from`/`to` + `k` | 線 | 上位 k 本の**ループの無い**経路（Yen）。`_extraPct`（最良に対する増分）・`_sharedWithBest` |
| `networkDisrupt` | 線 ＋ 区域（面） | 区域が触れる辺と区域内のノードを取り除き、**同じ網の無傷との差**を測る: 成分数・到達できなくなった対 `pairsLostPct`・残った対の迂回 `meanDetourPct`・`nodesIsolated`・（`from`/`to` を与えれば）`flowLossPct`・`topNodesLost`・`topEdgesRemovedByLoad`・**迂回した交通が乗る辺** `topEdgesGainingLoad` |

- **何も推測しない。** 費用は `weightField`、無ければ線の大円長（km）。⚠ **名指した費用が欠けた辺は除外して数える**
  （`edgesDroppedNoWeight`）——長さで代用すると、時間の列に km が混ざる。容量は `capacityField`、無ければ
  1 本 1（そのとき `capacityBasis:'unit'`＝流量は**辺を共有しない経路の本数**）。名指した容量が欠けた辺は 0 で
  数える（`capacityMissing`）。1 つの線が複数の片になるとき（MultiLineString・`nodesAt:'vertices'` での分割）は
  費用を**長さの比で分ける**（`costSplit`）——時間と長さには正確で、通行料には正確でない。
- **ノードはどこか。** 既定は線の**端点**。`snapKm` 以内の点は 1 つのノード（3 次元単位ベクトルの格子で探すので
  日付変更線も極も特別でない）。`nodesAt:'vertices'` は道路・鉄道のように**途中の頂点を共有して交わる**網で、
  共有された頂点でも切る。`nameFromField`／`nameToField` は線の始点・終点のノード名で、`from`／`to` はその
  **名前**か `"lng,lat"`（最寄りノード。距離は `fromSnapKm`／`toSnapKm` に出る）。`edgeLabelField` は要約での航路の名前。
- **標本は述べる。** 媒介と障害の対の数は、各起点から最短路木を 1 本歩く。起点が `maxSources`（既定 512）以下なら
  **全数**（`exact:true`）、超えると**固定シードの標本**を拡大して使い `exact:false`・`sourcesUsed` が述べる。512 は
  時間の予算（観測: 海底ケーブル 2,689 ノード・3,317 辺で最短路木 1 本が約 1 ms、障害の全体が約 1 秒）であって
  網の性質ではなく、パラメータである。全ての反復は**時間で譲る**（`ctx.tick`）ので、大きな網でも画面は固まらず
  中止ボタンは効く。
- **区域の判定が決められなかったら「触れていない」としない。** 幾何カーネルが答えられなかった辺は
  `zoneUndecided` に数え、台帳に載せる（記録は partial になる）。
- **ノードの答えは行の時間軸を継がない。** 行がノードなので、行ごとの時間軸が指す列は無い（定数の期間は網全体に
  ついての言明なので残る）。

⚠ **検証は総当たりでやっている**（`tests/gis-network-checks.test.mjs`）: 媒介は全最短路の数え上げ、最大フローは
**辺の部分集合の列挙**で見つけた最小カットと一致し、返されたカットは両端を本当に切って容量の和が流量に等しく、
代替経路は全単純路の列挙の上位 k 本、障害の損失は壊れた網を Floyd–Warshall で歩いた値と一致する。
**実データ**では海底ケーブル（`data/subcables.json`・3,491 本）に台湾海峡の区域を重ねる。この網は
**ケーブルごとに端点がつながっていない**（端点を共有しない）ので 226〜261 の成分に分かれる——つながりの問いに
答えるときの上限であり、データの性質として `componentsBefore` が述べる。

**船舶・港湾の問い**（「台湾海峡の海運が止まったらどの港・航路・産業が」）は、航路（線）と港（ノード名）を
データセットとして与えれば同じ op が答える。海運の航路と港のデータセットは**この層にまだ無い**ため、
いまは海底ケーブル・鉄道・LNG ターミナル網（`world-graph-store`）が実データで動かせる網である。

## 3. 由来 — `provenance` は札ではなくレシピ

```
{kind:'import', file, format, readAt, url?, sha256?}  取り込み — バイトが起源。Web ファイルの登録は取得元 URL と取得時の SHA-256 を保持する。
{kind:'op', op, inputs:[id…], params:{…}}    処理   — これだけで、もう一度走らせられる
{kind:'sketch', author, map, title, at, edges} 描いたもの — マイマップ（js/my-map.js）のその時点の写し。
                                             author は 'reader'（このブラウザの読者）か 'shared-link'（リンクで届いた地図）
{…, edits:{count, lastAt}}                   読者が値を編集した記録（§5.2）。種類は変わらない
```

`IntMapData.lineage(id)` が上流から順に、`dependents(id)` が「これを入力にしているもの」を返す。
**「半径を 5km から 10km に変えて再計算する」の実体はこれ**である（§4）。

### 3.1 意味は演算をまたぐ — 継承されるもの（#R759）

⚠ **たどれることは、述べていることではない。** `kind:'op'` の記録は入力の id を持っていたので
**上流までたどれば** coverage も単位も時点も読めた。だが読む者が居なかった——`js/gis-atlas.js` の
`datasetRow()` は**目の前の記録の** `provenance.coverage` を読むので、演算を 1 つ通った瞬間に
「一部しか取れていない」は planner から消えていた。**そこで、演算の出力が自分で述べる。**

| 欄 | 規則 | なぜその規則か |
|---|---|---|
| `coverage` | 述べた入力のうち**最も弱いもの**が残る（`partial` > `sample` > `all`）。`from` がどの入力の判定か、`inputs` が全入力の申告、`undeclaredInputs` が**何も述べなかった入力** | 答えは、それを作った入力より完全になれない。⚠ **沈黙は `all` ではない**ので、述べていない入力が 1 つでもあれば `completeness` を書かない（問いは開いたまま） |
| `time`（格子） | **標本が出力に入った入力**＝格子だけが投票する。1 つならそのまま・全部同じならそのまま・違えば**両方を含む区間**・1 つでも述べていなければ `null` ＋ `inputTimes` | 2020 年と 2025 年の差は 2020 年ではない。⚠ `rasterMask` の 2 番目（面）は画素を選ぶだけなので投票しない——**一覧ではなく事実**（それが格子か）で決まる |
| 列の `unit` | **名前が残った列**だけが、著者ごと引き継ぐ（`unitStated:'inherited'`・`unitStatedAt` が最初の主張者・`unitFrom` が出どころ） | 単位は値から測れない。⚠ 演算の出力は読者が宣言できない（`edit-would-contradict-recipe`）ので、運ばれなければ二度と付かない。⚠ 型は出力自身の測定のまま |

⚠⚠⚠ **(#R763) 継承は入力についてしか語っていなかった。** 上の 3 行はどれも「入力が何と述べたか」で、
**その run 自身が失ったもの**を運ぶ欄が無かった。`withGeoStats` は計算できなかった件数を数えて
`stats.geometryFailed` で返し、それを読むのは**そのターンの画面と応答だけ**で、記録には 1 バイトも
残らない。⇒ **入力が全部 `all` の buffer が 1,000 行のうち 120 行を落としても、出力は `all` を名乗った**
（系譜を遡っても見つからない——欠落は上流ではなく**ここ**で起きているから。
[[intmap-records-with-no-reader]]）。

| 欄 | 規則 |
|---|---|
| `computed` | その run が計算できなかった件数と理由（`{failed, why}`）。⚠ **取得の陳述とは別の欄**——「求めた範囲のうちどこまで取れたか」と「取れたもののうちどこまで計算できたか」は別の問いで、直し方も別 |
| `completeness` | 行を落とした run は **`partial`**。⚠ **入力の判定に上書きされない**（完全な入力から作られ、自分の一部を計算できなかった答えは、完全ではない） |
| `reason` | `op-rows-not-computed`。⚠ **語彙は `js/gis-sources.js` の `REASONS` 1 つ**——「なぜ `all` ではないか」の一覧が 2 つになってはならない |
| `from` | 入力の id ではなく **op の id**（どこで失われたのかを読者に述べる） |

⚠ **入力が 1 つも述べていなくても、run 自身の欠落は述べる。** 取り込んだファイルは coverage を持たない
ので、そこに buffer をかけて 120 行落とした記録が**何も述べない**のが同じ欠陥の後半だった。

⚠⚠⚠ **(#R763) 「どの入力が投票するか」が、代理で訊かれていた。** 上の `time` の規則は正しく書かれて
いる（「**標本が出力に入った入力**」）のに、実装は「**それは格子か**」を訊いていた。2 つは `rasterMask`
では一致する（面は格子ではない）が、**`resample` では一致しない**——2 番目の入力は**格子の形だけ**を
貸し、値を 1 つも出さない。⇒ 2020 年の a を 2025 年の b の格子へ合わせた記録が **2020–2025** を名乗り、
b が時点を述べていなければ **a の日付ごと消えた**（[[intmap-one-predicate-three-dimensions]]）。
⇒ **借りただけの入力を述べるのは、走った runner である**。それを知っているのは「`bDs.grid` だけを読む」
と決めたコードだけで、しかもそれは**この run についての陳述**であって op ごとの表ではない。

⚠⚠ **(#R763) 名前が変わった列の単位は、新しい名前へ付いていく。** `fieldStatements` は入力の単位を
**列名で**引き、`join` は**この app で唯一列名を変える op** である。⇒ `mass`（kg）は `joined_mass`
（無単位）になり、派生記録は読者の宣言を拒む（`edit-would-contradict-recipe`）ので**二度と付かなかった**。
⚠ 同じ関数の 11 行上にある衝突検査は `prefix + n` を見ていた——**片方の端では prefix が理解され、もう
片方では理解されていなかった**。改名を述べるのは改名した runner で、`fieldStatements` は渡されたものを
読むだけ（別の op の引数を推測しない）。

⚠ `provenance.coverage` は**取得の観測ではなく導出された陳述**なので `derived:true` を持つ。
Atlas へは `datasetRow()` が**投影**する（欄を書き写さない）——1 つの契約に読み手が 2 つあって、
片方しか知らない欄が蒸発する形は本番で 1 度出荷している（[[intmap-two-readers-one-field-list]]）。

### 3.2 ⚠⚠⚠ (#R774) 単位は運ばれていた。使われていなかった — `js/gis-units.js`

§3.1 は単位が**残る**ことについての節で、この層が単位を**読んだ**ことは一度も無かった。

**実測（出荷されていたビルド、どちらも `ok:true`）**:

| A | B | 返った値 | 出力単位 | 正しい答え |
|---|---|---:|---|---|
| 1,000 **m** | 1 **km** | **999** | null | 0 |
| 10 **°C** | 283.15 **K** | **−273.15** | null | 0 |

`diffResult` は綴りが一致すれば単位を継承し、違えば null にして、**引き算そのものは生の数で**やって
いた。⚠ **札を外しても数は正しくならない**——消えるのは誤りではなく証拠のほうで、
[[intmap-a-fix-that-removes-the-evidence]] が記録している形。

⇒ 規則は **`js/gis-units.js`** が 1 つだけ持ち、**op ではなく事実**（2 つの量が算術で組み合わされる）
に付く。`compare` の答えは 5 つ:

| 答え | 何が起きるか |
|---|---|
| `unstated` | 片方でも述べていなければ**何もしない**。⚠ **沈黙は不一致ではない**——この app の格子の大半は単位を述べておらず、それを拒むのは誰もしていない主張を理由にデータを断ること |
| `identical` | 綴りが同じ。表を引きもしない（この回の前とバイトで同じ） |
| `convertible` | 同じ量・違う大きさ。**格子では B を A の単位へ換算してから**引く／混ぜる |
| `incompatible` | 別の量。`unit-mismatch` で**拒む** |
| `unknown` | 綴りが違い、少なくとも片方が表に無い。⚠ **「わからない」は「同じ」ではない**ので拒む |

- **表は SI の定義値の原子だけ**で、`mm/h`・`kg/m^2`・`µg/m³`・`W/m2` は並べずに**解析**する
  （`m2`・`m²`・`m^2` は 1 つの式の 3 通りの書き方）。原子を足しても**拒否が答えに変わるだけ**で、
  答えが別の答えに変わることはない。
- **°C と °F はオフセットを持つ**ので、**読みの換算と差の換算が別**（`convert(…, {difference:true})`）。
  合成の中の `°C`（`°C/km` ＝ 気温減率）はオフセットを落とす。
- **式の中では換算しない。** `compute` と `rasterCalc` は読者が書いた算術なので、`+` と `−` は
  **同じ綴り**だけを通し、違えば `unit-mismatch` で**演算子と両方の綴りを名指して**拒む
  （評価器は換算しないので、`m` と名乗った答えを返すのは誰も述べていない主張になる）。
  読者は `a + b * 1000` と自分で書き、その主張はレシピに残る。
- **リテラルは中立**（`t − 273.15` は拒まない）。⚠ これは計測ではなく**判断**で、
  `js/gis-units.js` の頭にそう書いてある。
- `×` と `÷` は**綴りを作らない**（`km·kg` は誰も書いていない単位）。ただし `compute` は
  **導けた単位を出力の列に付ける**——#R759 が付けられなかった半分で、
  `applyInherited` は列**名**で引くのに、その列はこの瞬間まで存在しなかった。

### 3.3 ⚠⚠⚠ 量は列のものである — 呼び手が毎回打ち直すものではない

「12」は何かの 12 であり、**総量か密度か区分か**は単位よりさらに測れない。その宣言
（`kind` / `space` / `time` / `period` / `unit` / `denominator`。語彙の正本は
`IntMapGisUnits.quantityVocabulary().specFields`）を持てたのは**ラスタのバンドだけ**で、ベクタの列は
単位しか持てなかった——`js/gis-ops.js` の註が自分でそう書いていた。だから `aggregate` は
`params.quantity` を**鎖の段ごとに打ち直されない限り** `undeclared` のままで、著者が完全に記述した
列の上で「誰も述べていない」と判定していた。

- **列が自分で述べる。** `IntMapData.declareField(id, name, {quantity})`。列には `quantity` と
  **著者** `quantityStated`（`source` ＝上流／`reader` ＝読者／`inherited` ＝前の段から）が載り、
  単位カーネルが読めない宣言は**入口で拒まずに** `quantityRefused` として列に付く
  （判定できないビルドで「読めない」と答えないため。`typeRefused` と同じ形）。
- **格子の列＝そのバンド。**「どのバンドで」と「どの列で」は 1 つの選択なので、バンドの宣言は
  `fields[]` にも同じ値・同じ著者で載る（載っていなかったので、列に訊く読み手には沈黙していた）。
- **`aggregate` / `zonal` は列の宣言を使う。** 呼び手が述べればそちらが勝ち（この run についての、
  より新しく具体的な陳述だから）、**誰が述べたかが記録に残る**——`quantityStatedBy` は
  `caller` / `column` / `band` の 3 つで、表が述べたことを格子が述べたとは言わない
  （[[intmap-data-must-not-claim-an-author-it-lacks]]）。⚠ 両方が黙っていれば `undeclared` で、
  実行は #R783 のときと 1 ビットも変わらない。
- **列名が残る経路では量も残る。** `filter` は行を選ぶだけで列は同じもの、`join` の接頭辞は改名——
  §3.1 が単位について述べているのと同じ理由で、結合はその両方を運ぶ。⚠ **単位が無くて量だけの列**が
  あるので（土地被覆の区分は `category` で、単位を付けると拒まれる）、継承の門はどちらか一方で通る。
- ⚠ **判定は何も変わっていない。** `denominator`（割合が何に対する割合かという**列の名前**）は
  運ばれるだけで、この層は解決しない——`aggregation` が返す答えも `comparableQuantity` の答えも
  述べる前と同じで、換算の倍率も 1 つも動かない。だから保存したレシピは同じ数に再生する
  （この変更では `js/gis-units.js` の `KERNEL_VERSION` は `units-2` のままだった。その後の `units-3` は
  °C・°F・K の換算を有理数で厳密にし（0 °C は 31.999… ではなく 32 °F）、`ftUS`・`坪`・`mmHg`・`inHg` を足し、
  `percentile`・`stdev` を自分の語として判定するようにした版。 `units-4` は千分率を百分率とは倍率の異なる比率として扱う）。

---

結合で追加する列は、実行結果の `provenance.outputFields` に入力 ID・版・元の列名を記録する。
単位と数量の宣言はこの対応から継承するため、左右に同じ列名があっても、それぞれの単位と数量を保つ。

## 4. プロジェクト保存 — `js/gis-project.js` (`window.IntMapGisProject`)

**保存する**: 取り込みは**本体ごと**（features）、処理は**段だけ**（`op`/`inputs`/`params`）。
順序は `lineage()` 展開で入力が必ず先になる。置き場は **IndexedDB**（`intmap-gis`）。
小さい本体とレシピは `projects` に置く。packed または大きいベクターの本体は `project-parts` へ順に書き、
すべての断片が確定してから `projects` の manifest を公開する。一覧は分割済み本体を開かない。
復元はベクターを一塊ずつ読み、必要に応じて実行中の退避先に渡す。ラスターの断片は Blob として保持し、
窓の読出しに必要な断片を数値配列に戻す。開いた入力は元のプロジェクトを消した後も読める。
中止後に同じプロジェクトを開くと、同じ入力版を保持している完了済みの段から続ける。
過去のインライン本体も同じプロジェクト画面から開ける。

**保存しない**: 基図・カメラ・有効レイヤー・タブ・年。それは `js/session-tabs.js` の持ち物で、
**同じ事実を 2 か所に持たない**。

**処理の結果を保存しないのはなぜか** — レシピがあるなら再生できるし、保存すると**入力を変えた
ときに結果だけが古いまま残る**。

⚠⚠⚠ **それは今も 1 バイトも動いていない。ディスクに書かれるのは今もレシピだけである。**
足したのは**このタブの記憶の中に置く、1 回の実行の記憶**で、**それを生んだ条件が全部同じだと
測れたときにだけ**引ける。鍵はその条件の sha256 で、軸は 5 つ:

| 軸 | 何を取るか |
|---|---|
| 入力の**中身** | 各入力の payload の sha256。⚠ **バイトであって時刻ではない**——`createdAt` はどちらの側からも鍵に入らない（作り直して同じものが出たなら同じものである） |
| 入力の**条件** | `describe()` を**丸ごと**（CRS・時間軸・列と単位とその著者・バンド・`stale`）＋読者の `declarations()`。手で選んだ欄の一覧にしない |
| 入力の**上流** | op でない祖先の `provenance` そのまま。中身の hash は「何を含むか」を、これは「何の記録か」を述べる |
| **パラメーター** | `op` / `params` / `title`（出力の題名は入力の題名から組まれる） |
| **カーネルの版** | `engineNow()` ＝ #R749 の発見。⚠ 版を述べない部分があれば判定は `unknown` で、**測れないエンジンには鍵を作らない**（「測れなかった」を「同じ」にしない） |

- ⚠ **引いた記録は信じずに突き合わせる。** 復元はレジストリの `add()` を通り、戻ってきた記録の
  記述を**丸ごと正規化して**比べる。1 つでも違えば**その記憶を捨てて op を走らせる**——
  「レシピとキャッシュが食い違う」を、起こりにくいのではなく**その瞬間に到達できない**ようにする。
- **扉**: `IntMapGisProject.cache` の `keyFor(step, part)`（鍵、または**鍵が無い理由**）/
  `putValue` / `getValue`（段の一部＝warp の 1 窓のような断片の受け皿。中身の意味は計算した者のもの）/
  `stats()`（`hits` / `misses` / `stored` / `evicted` / `unkeyable` / `mismatched` / `tooLarge`）/
  `limits()` / `configure()` / `setEnabled()` / `clear()`。
- **キャッシュは件数とバイト数の両方で制限する**（既定 24 件・48 MiB）。TypedArray は実バイト数を数え、
  JS の行は UTF-16 とスロットの保守的な概算を取り、予算に収まるものを複製する。溢れは LRU。
  タブ内で同じ版の入力指紋を共有する。packed 入力のキャッシュ指紋は、順序付きのチャンクごとに属性と座標本体を読む。
- **使い回した段は「計算し直した」と報告しない**: `load()` と `setParams()` が `reused` を返し、
  `restored` / `rebuilt` には**変わらず入る**（同じ答えが同じ id で在る、というのは同じ事実だから）。
- ⚠ 切れば（`setEnabled(false)`）この module は #R783 のときの経路をそのまま通る。

**`setParams(datasetId, params)`** が引数を差し替えて（渡した鍵だけ・渡さない鍵は保持）、対象と
**その下流**をトポロジ順に、**同じ id のまま**走らせ直す。循環は `cycle` で拒む。

⚠ **保存するものが #R749 で 2 つ増えた。両方とも「レシピで再生する」設計の帰結である。**

**① 利用者が宣言した列の型・単位。** `IntMapData.declarations(id)` が出し、
`restoreDeclarations(id, decls)` が戻す。取り消し履歴とは**寿命が違う**——undo はキーストロークだが、
「この列は人数か、人口密度か」「単位は m か km か」は**操作履歴ではなくデータの意味**である。
⚠ **戻すときも実データに対して検証する**（宣言したときと同じ経路を通る）。データが動いていて
成り立たなくなった宣言は**写さずに断り**、`declarationsRefused` として読者に届く——保存された
宣言を無検証で写すのは、`.agents/rules/historical-verification.md` §2 の 3 が禁じる形そのもの。

**② どの実装が計算したか。** op の段は `engine:{ops, geometry}` を持つ。⚠ **同じレシピは、実装が
違えば同じ答えではない**——#R743 が `union` と距離のふるいの**答えそのもの**を変えたので、その前に
保存されたプロジェクトは今日ひらくと違う数を持つ。読み込みは **「同じ」「違う」「測れなかった」の
3 つ**を区別して返し（`engineChanged` / `engineUnknown`）、パネルがそれを文にする。
⚠ **再計算は止めない**（読者のプロジェクトを開けなくするのは過剰）。⚠ **測れなかったものを
「同じ」に畳まない**——「読めなかった」を「同じ」の証拠に使う形は、この記録が繰り返し捕まえている。

版そのものは各カーネルが持ち（`version()` を述べる `IntMapGis*` の module）、
**バイトが動いたのに版が動いていなければ門が落ちる**（台帳 `scripts/gis-kernel-versions.mjs`、
測るのは `tests/shell-gis-upload-raster-checks.test.mjs` #R749 ⑨）。手で保つ版は最初の 1 回で腐り、
**腐った版は版が無いより悪い**——変わったエンジンについて「同じです」と述べるから。

⚠⚠⚠ **#R752: 台帳そのものが手で並べた一覧だった。** `engineNow()` は `{ops, geometry}` の 2 つを
名前で訊いており、**書かれた時点で既に誤っていた**——#R749 は `js/gis-raster.js` と `js/gis-warp.js` を
**同じ回に**作って、どちらも訊いていない。だから bilinear で再標本化した段は、今日の bilinear が
何であれ黙って再生され、`engineChanged` は何も言わなかった。`js/gis-expr.js`（`compute` が計算する
もの）も、`js/gis-index.js`（#R743 が**本物の対を捨てている**と実測したふるい）も同じ。

⇒ **いまは発見される。** カーネルとは「`version()` を述べる `IntMapGis*` の module」という**事実**で
あって、このファイルに書かれた名前ではない。比べる部分も一覧ではなく**保存側と現在側の和集合**で、
保存に在って今 measurable でないものは `unknown` になる（「もう載っていない」は本物の違いである）。
⚠ そして **GIS の module は、記録されたカーネルか、`NOT_A_KERNEL` で理由を述べた非カーネルかの
どちらかでなければならない**（`tests/atlas-gis-checks.test.mjs` #R752 ⑤）。どちらでもないファイルは門が落とす
——**省略と決定の違い**がそこにある。⚠「まだ版を付けていない」は理由ではない。

ベクター本体には、出典・上流から継承した単位と数量の宣言も保存する。
読者自身の宣言は既存の再検証経路を通して復元する。

### 4.1 失敗した再計算は、鎖をその場に残して印をつける

ここは 2 つとも壊れていた。**⑴ 失敗した段は既に消されていた**——id を空けるのは作り直しに必要な
手順だが、**失う**のは違う。op が断る半径を打った読者は編集中のデータセットごと失い、次の
`setParams` は `no-such-dataset` としか答えられなかった。**⑵ その下流は触られもしなかった**ので、
**古い引数での答えを持ったまま**レジストリに残り、パネルは並べ、地図は描き、次の op は食べた。

いまは **各段が commit-or-restore** である。古いレコードを保持したまま走らせ、失敗したら**戻して**
`stale` を立て、そこから下流全部へ伝播する。

- `failed[]` は呼び出し元への報告（実行されなかった段は `upstream-failed`）。
- `stale` は**データセット自身が持つ状態**で、パネル・地図・次の op が読むのはこちら。
  ⚠ 伝わるのは**根本の理由**（実際に断られたコード）であって `upstream-failed` ではない——
  読者が直すのは根本のほうで、症状の言い換えに上書きすると診断が消える。
- 地物は**消さずに残す**。実際に計算された最後の答えは、空のパネルより読者にとって価値がある——
  **ただし、全員がそれを何であるかと述べている限り**。だから `js/gis-ops.js` が `input-stale` で
  断り（§2.3）、パネルがバッジを出す。**誰も検査しない状態は、状態ではなく飾りである。**

⚠ **`ok` は部分成功を true にしない**（`failed[]` が空のときだけ true）。

⚠ `failed[].why` には **op が返した `why` がそのまま入ることがある**。`op-failed` に潰すと、
読者に必要な 1 文（何が悪かったのか）が消える。
⚠ IndexedDB が無い環境では**黙って成功を返さない**——`storage-unavailable` を返し、
`available()` が false を返す。1 回 open に失敗しただけでは殺さない（「今ディスクが一杯」と
「そもそも無い」は別の主張）。

---

回答からの復元も列宣言の復元口を通る。`gis-recovery.js` は版と列宣言、宣言時刻を保存し、
古い保存のうち列情報に読者の宣言が残るものからは宣言を再構成する。
復元後の編集・取り消しでは、値とともに列の意味を保つ。

### 4.2 ⚠⚠⚠ (#R765) 「作業を再開できる」と「その結果をもう一度出せる」は別のこと

§4 の保存は分析を**再開可能**にする——入力は本体ごと戻り、処理は再計算され、エンジンが変わっていれば
そう報告される。それは正しい設計で、**再現性ではない**。別のエンジンで、更新された上流に対して、
別の時刻に再生されたレシピは、**古い答えの名前を着た新しい答え**である。

⚠ **足りなかったのは倉庫ではなく文書だった。** 分析を他人に——あるいは自分の半年後に——渡すとき、
問いは「**この数は何から、どうやって出たのか**」で、その答えは 4 つのモジュールに散らばっていて、
手で歩かないと集まらなかった。`manifest(id)` が 1 度歩いて書き出す。

```
{ id, title, producedAt, manifestVersion,
  engineNow,                      いまの版（各段の engineThen とは別の主張）
  steps: [ 入力が先の順に
    { id, title, kind, origin,    'import' | 'layer' | 'layer-raster' | 'op' | …
      recipe,                     op のとき: {op, inputs, params} ——もう一度走らせられる形
      engineThen,                 その段を計算した版（記録されていなければ null）
      acquisition,                取得のとき: {layer, bounds, statedTime, at}
      coverage,                   どこまで答えられたか＋演算が何行落としたか（丸めず全部）
      crs / sourceCrs / time,
      fields,                     列と、その単位と、誰が述べたか
      bands,                      格子のとき
      fingerprint } ],            中身の SHA-256（正規化 JSON）
  answer: { fingerprint, count, kind },
  gaps: [ { step, gap, means } ] }
```

⚠⚠ **いちばん重要な欄は `gaps` である。** このアプリが**自分の答えについて本当に知らないこと**を
並べる——版を持たない上流・バイトを保存していない取り込み・エンジンが自分を刻む前に計算された段・
指紋を取れなかった環境。知っていることだけを並べた文書は「**知らない**」を「**全部だ**」の代わりに
する形（[[intmap-one-store-was-asked]]）で、他人の数を検算する読者が最初に要るのはこちらである。
⚠ **`gap` は読者向けの文を持つ**（`means`）。コードだけでは届かない。

⚠ **指紋はレシピではなく答えに対して取る。** 1 つのレシピの 2 回の実行は同じ分析で、
**同じ答えかどうかは別の問い**であり、出てきたものをハッシュしないと答えられない。
`verify(id, manifest)` が **「同じ」「違う」「測れなかった」の 3 つ**を返す
——指紋を取れなかったものは一致ではない。

⚠ **正規化しないと指紋ではない。** `JSON.stringify` は挿入順にキーを書くので、同じ地物を別の経路で
組んだだけで別の指紋になる。深さを問わずキーを整列させる。⚠ **配列の順は保つ**——地物の並びは
答えの一部である。⚠ **格子は画素の並びと「どこに置かれているか」の両方**から取る（同じ画素が別の
場所に置かれているのは別のデータで、#R756 の往復検査が捕まえたのもその種類である）。

⚠ **記録が、自分を計算したエンジンを述べる**（#R765）。#R749 は保存する段に版を書き込んだが、
それは**開き直したプロジェクトだけ**を覆う。いまレジストリに在る記録——読者が見ていて、いま
書き出そうとしているもの——は何も述べていなかった。後からカーネルに訊くのは**別の問い**
（「いま何が載っているか」）で、2 つが食い違う場合こそ版が在る理由である。
⚠ **配る者が居なければ黙る**——`js/gis-project.js` が載っていない状態で計算された記録は版を持たず、
`manifest()` はそれを**今日の版で埋めずに** `engine-not-recorded` の gap として報告する。

### 4.3 ⚠⚠ (#R765) 自分の読み手で読み直せることは、他人が開けることではない

#R756 は「**書き出せた**」と「**読み直せた**」を分け、3 形式すべてを既存の読み手で許容幅 0 で
読み返した。正しい第一段で、その註が述べていなかった限界がある:

> **一緒に作られた書き手と読み手は、他の誰にも開けないファイルについて一致できる。**

タグの順を間違えても、QGIS が要るタグを落としても、述べたバイト順と実際が違っても、
**同じ仕様書の同じ読み方から作られた読み手**は、いちばん許してしまう読み手である。往復は緑のまま、
ファイルは他所で開けない。**不一致を出せない比較は何も測っていない**
（[[intmap-prefilter-erred-inward-under-a-comment-saying-outward]]）。

⇒ `tests/geo-gis-export-checks.test.mjs` (#R765) は **TIFF 6.0 / GeoTIFF 1.0 の仕様から書いた読み手**を
テストの中に持つ。`js/gis-geotiff.js` も `js/gis-export.js` の定数も**取り込まない**——タグは
**番号で**知っている（33550 / 33922）。バイト順の印・magic 42・IFD の項目数・オフセットがファイルの
中に収まっていること・**述べた `SampleFormat` と実際に書いたバイトが一致すること**を、
寛容な読み手なら素通りするところで厳しく見る。⚠ **参照が本当に不合格を出せることも測る**
（壊したファイルを 3 通り作って、実際に拒むこと）。

⚠⚠ **これが主張していないこと。** この読み手は **GDAL ではない**。ここが緑なのは
「**仕様どおりに書けている**」であって「**QGIS で開ける**」ではない——後者は実際に第三者の実装で
読んで初めて言えることで、**このリポジトリはオフラインではそれを言えない**。その線は、
埋めずにここに書いておく。

## 5. 横断クエリがこの層を読む向き — `js/atlas-query.js`

`data.query` の `from` に**データセットの id をそのまま書ける**。列は `fields[]` そのもので、
cost 0 ・ origin `raw`（＝出典レコードの項目の写し。この行が持っている）。

`output:"rows"` は条件に合う行を返す。件数だけなら `count`、該当の有無だけなら `exists` を指定する。
どちらも表や地図のピンを作らず、結果は `summary` に載る。欠測があると否定は `null` になる。
`spatial` の `nearer_than` は地物の形と対象の形の距離を直接判定する。到達範囲を形として描く、または圏域内を集計する
場合は、GIS の `buffer` で形を作る。徒歩や車の所要時間による範囲は経路ネットワークで求める。

⚠ **押し込み（登録）ではなく引き（pull）である。** クエリ engine は遅延読み込みなので、
セッションの早い段階で「engine に登録する」経路は**まだ存在しないモジュールへの登録**になり、
その取りこぼしを直す**再生**という 2 つ目の正本ができる。代わりに `run()` / `catalogue()` /
`tables()` の入口で `syncUserTables()` がレジストリを**その瞬間に読む**。規則は 1 つ、評価は遅く、
ファイルがいつ来ても正しい。

⚠ **線と面は自分の形を持ったまま渡る。** 行は元の geometry への**参照**（コピーではない）と
その外接矩形を持ち、**空間の判定は全部その形で行う**。表に出る 1 点はいまも外接矩形の中心だが、
**そこからは何も測らない**——そして**行が自分で**「この座標はここで計算した代表点である」と述べる
（以前は注記が結果全体に 1 回付くだけで、どの行が実点でどの行が導出点かを読者は区別できなかった）。

⚠ **これが `near` にできないことである。** `near` はピンとピンのあいだを測る。線や面には 1 つの
ピンが無く、その代わりが外接矩形の中心だった——C 字の区域や湾曲した道路では、**その中心は形の外**
にある。だから `spatial` 句が別にある:
`{"rel":"within"|"contains"|"intersects"|"nearer_than","of":TABLE|"geometry":GeoJSON,"km":num,…}`。
`within` は相手の表を**1 つの集合として**扱う（どの構成員の中にも無いが和集合の中にある行が、
正しく中に入る）。`catalogue()` はこの一覧を**実行する側の宣言から導出**して返すので、
planner が見られない述語を足すには、宣言に無いものを実行するしかない（#R582 の形を避ける）。

⚠ 述語は 1 種類しか書かない。形を持たない行（内蔵の点の表）には `[lng,lat]` の Point を組んで
**同じ述語へ渡す**。

---

照会結果は、手元の候補を評価し終えたかを `processingComplete`、結果セット全体がそろったかを
`completeRows` で返す。GIS 由来の表では、取得範囲・完全性・使用版・古い結果の印を
`datasetSources` に保持し、Atlas 保存用の結果にも運ぶ。属性列だけを指定した照会では属性スライスを読み、
地図ピンを表示する場合は絞り込んだ行の形状を読む。空間条件や座標列が必要な場合は非同期のチャンク読み出しを使う。

## 5.1 地図のレイヤーを入力にする — `js/gis-layers.js` (`window.IntMapGisLayers`)

`sources()` は**一覧を持たずに数え上げる**——`IntMapLayers.list()` のうち `featuresIn` に答える行と、
geo-engine が持つ geojson source。手で並べた一覧は、次に足されたレイヤーを黙って落とす。
`read()` は**形状も属性も落とさない**。`toDataset()` が `IntMapData` に登録し、`provenance` は
`{kind:'layer', layer, bounds, at, statedTime}`＝**いつ・どのレイヤーの・どの範囲を読んだか**。

⚠ **#R732 の時点で、このファイルの呼び出し元は 0 件だった（#R735 で直した）。** 橋は作られ、検査され、
3 つの文書に書かれ、そしてプログラムの中で参照していたのは**その検査とその散文だけ**——読者は地図の
レイヤーを分析に入れられなかった。入口は `js/gis-panel.js` の「地図から取り込む」節で、
`sources()` を並べ、`toDataset()` と `toRaster()` を呼ぶ。**呼ばれない export は機能ではない。**

⚠ **レイヤーが述べる時刻は文であって時刻ではない。** `IntMapLayers.state(id).time` は読者に向けて
書かれている（「直近 24 h」「2020-06-15 12:00 UTC」「1889」）。だから 2 通りに運ぶ——文は
`provenance.statedTime` にそのまま、`time` の宣言は**その文が実際に時刻として読めるときだけ**。
「直近 24 h」を瞬間として宣言するのは、この製品が記録している
「誰も述べていないことを地図が述べる」欠陥を別の場所で再演することである。

⚠ **数値レイヤーは `toRaster()` で格子になる**（§1.4）。半分は地物ではなく**場**で、
`sampleAt` に 1 点ずつ訊く契約しか無いので、**1 画素 1 await** である——だから上限を書く代わりに
`signal` で中止でき `onProgress` で進捗を述べ、行ごとにイベントループへ譲る。
⚠ 消えているレイヤーは `layer-not-sampling` で拒む（消えているレイヤーは格子を読み込んでいないので、
全画素が穴になる＝「何も無い」ように見える測定になる）。

⚠ **保存は body（地物そのもの）で、レシピの再実行ではない。** レイヤーの中身は時刻で変わるので、
残すべきは「あのとき読んだもの」である。

⚠ **地図側の窓も直した。** `js/map-ui.js` の `_srcFeatsIn` は「箱に入っているか」という問いを
`geometry.type === 'Point'` で代用していたので、**レイヤーが持つ線と面は必ず 0 件**だった。

---

## 5.2 属性の編集と取り消し — `js/gis-datasets.js`

取り込んだ値は**読み取り専用ではない**。`editValues` / `addField` / `removeField` / `renameField` が
値と列を変え、`undo` / `redo` / `history` が戻す。⚠ **この機能の本体は、何を拒むかである。**

- **op の出力は編集しない**（`edit-would-contradict-recipe`）。その記録の地物は**自分のレシピが出す
  もの**であり（§3）、編集するとその等式が壊れる——`setParams` の再計算が読者の編集を黙って消し、
  §4 の「結果を保存しないのはレシピがあれば再生できるから」が同時に偽になる。**取り込んだ側を
  編集するか、編集用の複製を作る**。
- **ラスターは編集しない**（`edit-needs-features`）。画素は属性ではない。
- **`stale` な記録は編集しない**（§4.1 と同じ理由。古さが編集で見えなくなる）。
- **下流のある列は消さない・改名しない**（`field-has-dependents`）。その列を読んでいるレシピが
  再実行できなくなり、そのとき列はもう戻せない。`time` の宣言が名指す列も同じ
  （`field-in-time-axis`。無い列を名指す宣言は §1.5 が防いでいる形そのもの）。
- 値を編集すると `fields[]` と `count` と `withGeometry` を**測り直す**。宣言した型が成り立た
  なくなれば外して `fields[].typeRefused` を立てる——編集で `"abc"` が入った number 列は、もう
  number ではない。黙って number のままにするのは**誰も述べていない主張**である。
- 値の編集は `input-edited`、型・単位・量・地理的基準など意味の変更は `input-semantics-changed` として
  下流を `stale` にする。意味が実際に変わったときだけ `semanticRevision` を進める。演算の由来に入力の版を
  保持し、計算中に入力が変わった場合は登録前に止める。保存済みの旧版は、当時保存された宣言とともに復元できる。

⚠ **`provenance.kind` は `import` のまま**で、`provenance.edits = {count, lastAt}` が足される。
バイトが起源であることは編集で変わらないが、**読者が触ったことは読者に見える**必要がある。

⚠ **取り消しは session の中だけ。** 履歴は**逆操作**（どの行のどの列が何だったか）で持つので、
4 万件の表を 20 回編集しても地物の複製は積まれない。保存に乗るのは**編集後の本体そのもの**
（取り込みは body ごと保存される・§4）——だから編集は再読み込みを越えて残り、取り消しの履歴は残らない。

**列の型と単位は宣言できる**（`declareField`）。⚠ **型の宣言は実データに対して検証する**
（§1.5 と同じ規則。`number` と宣言された列に数として解けないセルが 1 つでもあれば、件数と実例を
添えて `field-type-refused`）。⚠ **単位は検証できない**——`km` と書かれた列が km である保証は
どこにも無いので、`fields[].unit` の隣に `unitStated`（`reader` か、ラスターの band なら `source`）を
持つ。**測ったことにしない。** 測定値の `type` は宣言で上書きされず、読者は
「測ると text・読者が number と宣言」を区別できる。

---

## 5.3 属性値による着色 — `js/map-ui.js`

取り込みは 8 色パレットの循環 1 色で描かれていた。いまは `GeoJSONUpload.style(ref, spec)` が
**列の値で塗る**——`categorical`（値ごと）と `graduated`（`quantile` / `equal`）。

- ⚠ **数かどうかを自分で判定しない**——`IntMapData` に訊く（§1.1 が「型づけの規則は 1 か所」と
  述べている。特に `"01100"` は数ではない）。訊けないセッションでは `graduated` を名前を付けて断る。
- ⚠ **欠損は色ではない。** 値の無い地物は「0 の色」ではなく**欠損の色**で描き、件数を凡例に出す。
  0 として塗れば、読者は空欄を最小値として読む。
- ⚠ **上限を超えた分を捨てない。** 色より多い分類は「その他」に畳み、**畳んだ件数を凡例が述べる**。
- ⚠ **地図と凡例は同じ snapshot**。凡例は `style()` が返したものを描くだけで、数え直さない。
- 描かれたレイヤーとデータセットは**識別子で結ぶ**（`GeoJSONUpload.link` / `find`）。綴り（title）で
  結ぶと、同じ名前の 2 ファイルで壊れる。

---

⚠ **座標の無い表をこの層に入れる入口は、データスタジオ（`js/data-studio.js`）である**——場所の列を値で判定して行ごとに場所の鍵を
決め（`js/table-bind.js`）、国は Natural Earth の国のデータセットに **`join`**（鍵の列 `place_key`、右は一意を要求＝`duplicates:'refuse'`）、
都市は点のデータセットとして登録し、どちらも **`draw()`** と **`style()`** で塗る。新しい演算も新しい分類器も持たない
（[`docs/architecture/07-map.md`](architecture/07-map.md) §7.3h）。

## 5.4 Atlas がこの層に処理を依頼する — `js/gis-atlas.js` (`window.IntMapGis.atlas`)

§5 の `data.query` は取り込んだデータセットを**読む**。⚠ **作らせる経路は #R743 まで 1 件も無かった**
——だから Atlas ができる空間解析は、誰かが既にアプリの機能として作ったものだけだった。

**能力は 2 つで、op ごとには 1 つも無い。**

| 能力 | 何をするか |
|---|---|
| `data.gis` | `{"type":"gis","op":OP,"inputs":[REF,…],"params":{…},"acquire":{…}}` を走らせ、**登録されたデータセットの id** を返す。⚠ **`op` を述べなければ「取得だけ」**（#R759） |
| `map.drawDataset` | `{"type":"gisDraw","dataset":REF}` — 出来たものを地図に描く |
| `data.gisExport` | `{"type":"gisExport","dataset":REF,"format":ID,"band"?,"dataType"?}` — データセットをファイルにして読者の端末へ保存する。⚠ **`format` は列挙しない**——正本は `js/gis-export.js` の `formats()` で、形式の無指定・未知の指定は**書き手が宣言する全 id を載せて断る**。リスクは `persist` / 確認は `explicit`（ファイルが端末に残り、外部の内容を見た後の自発的な提案には読者の同意が要る）。答えは**保てなかったもの（図形の無い行・表記の無い値・ライセンスの置き場）を先に**述べる |

⚠ **取得条件は #R759 まで 1 つも渡っていなかった。** この扉は `layers.toDataset(id, {})` ——
**空の object** を渡していたので、`js/gis-sources.js` が持つ 8 欄の契約のうち planner が使えるものは
**0 個**だった（画面のパネルは 3 分の 1 を使っていた）。いまは `acquire` が要求そのもので、
**カメラではない**:

- ベクタ: `bounds` / `where` / `fields` / `limit` / `cursor` / `time`
- 格子: `bounds` / `width` / `height` / `where` / `unit`（`sample` は #R743 の綴りで、同じ 3 欄。
  **両方に別々の窓を書いたら断る**——どちらを意味したかはこの file には分からない）

⚠ **語彙の正本は `js/gis-layers.js` の `acquireFields()` 1 か所**で、Atlas 側は**訊く**。
知らない欄は**名前を挙げて断り、拒否が語彙を運ぶ**。⚠ **`op` の無い依頼は取得**であり、答えは
取れたものの行・その `coverage`・続きがあるときの `next`（次は `acquire.cursor` に載せる）。
これは能力の追加ではなく**同じ `data.gis` の別の形**である——形ごとに能力の行を足すのは、この層が
作らないと決めている手書きの一覧そのもの。

⚠ **目録は `ops()` そのもので、写しではない。** op を `DECL` に 1 本足せば、その日のうちに画面にも
Atlas にも出る。Atlas 側に op の一覧を書くことは、#R732 が画面で測った欠陥（`ORDER` が 4・`DECL` が 9）
を別の場所で作ることである。⚠ **ひとつだけ導出できない一覧がある**——読者（模型）が読む案内文は
GIS のチャンクが読み込まれる前に送られるので `DECL` に訊けない。だから**検査が案内文を `DECL` と
突き合わせる**（`tests/geo-gis-ops-checks.test.mjs` #R743 ⑨）。名指しするのは #R733 の実測が理由で、
**渡されていることを知らされていない能力は使われない**（模型は 8 手すべてを検索に使った）。

**入力**は登録済みの id・`dataset:<id>`・題名・`layer:<id>`（地図のレイヤー）。⚠ **レイヤーを入口にしていないと
Atlas は鎖を始められない**——何も取り込んでいないセッションは、空の台帳と、データで埋まった地図を
持っている。格子の枠（`sample`）は**述べさせる**——ここで決めた窓と解像度は、誰も頼んでいない測定に
なる。**解決できない参照は、何が在るかを添えて断る。**

⚠ **計算と描画が別の能力なのは観測器のため**（#R736/#R737）。「訊かれたときだけ描く」ものが
「地図に書き込む」と宣言すると、動かなかった地図を観測器が測って**正しい答えを `not_rendered` と
呼ぶ**——実測で 21 手・10 分がその再試行に費やされた。パネルでも「作る」と「地図に描く」は
別のボタンである。

`web.fetchFile` をブラウザの子 AI が使うと、ダウンロードした GIS ファイルを共通の取り込み口で
セッションに登録し、描画やパネル表示を行わずに `web.dataset.id` と出典を返す。親の呼び出しでも
`draw:false` で同じ経路を選べる。登録直後から `data.gis` の入力にでき、表示は `map.drawDataset` で行う。
`data.gisRemote {action:"search",origins:["held"],inView:true}` は登録済みのデータに限って
現在の地図との範囲関係と交差する境界枠（`overlapBounds`）を返す。明示的な `bounds` も使える。結果には判明している形式、ラスター解像度、
バンドに記録された欠測値と実測済みの欠測数、またはベクタの座標なし行数が付く。範囲の重なりは
境界枠で判定する。枠内のすべての地点で値が得られるという意味ではない。

### 回答から GIS の版を開き直す

回答が参照した登録 ID・版は、同じタブの再読み込みで開き直せる。回答の記録は GIS の本文と独立して保持し、
GIS の本文は端末内で暗号化する（`js/gis-recovery.js`）。通常ベクタは地物の束、分割ベクタは属性と
型・座標のチャンク、ラスターはバンド内の部分に分けて書く。すべての書き込みが成功した版だけ参照を確定する。
大きな単一地物の座標列は、同じ地物の順序・型・座標の精度と属性を保ったまま複数の保存部分に分けられる。
回答本文と出典は GIS の展開を待たずに戻る。ラスターの版を登録するときはメタデータを読み、
描画・演算・書き出しが指定したバンドを必要になった時点で読み込む。出力に全バンドを含める操作は全バンドを読む。
容量不足や保存中の版の更新で作業が中断したとき、その試行が書いた部分を取り除く。すでに参照されている版は読める。
複数の回答が同じ登録・版を参照するときは保存を共有する。分割ベクタの退避済み座標は必要になったチャンクだけ読む。
保存した回答から版、版から各部分へたどれる間は、端末の期限回収がその一式を保持する。別タブが回収を実行する場合も、
保存の有効期間内の回答と開いているタブの回答を起点にする。参照情報を持たない旧形式の暗号化データは、
元のタブで版を読み戻したときに参照を登録する。

### 対象を指定して公開地物を取り込む

`web.fetchFile` の `select` に `ids`（地物 ID）、`where`（属性値の完全一致）、`geometry`（要る
GeoJSON の形状種別）を指定できる。指定した条件をすべて満たす地物が登録と描画の対象になる。結果には
識別条件の一致件数、形状まで一致した件数、形状の条件で除外した件数が付く。対象地物を得るには一致が
必要で、表の読み込みや公開ファイルの取得で止まった場合は取得した段階が分かる。

GTFS Schedule の ZIP は、一つのフィードを成すファイルの組み合わせから認識する。`select.gtfs` の
`date`、`tripId`、`routeId`、`directionId`、`shapeId`、`agencyName`、`transitModes`、停留所の指定を組み合わせて目的の便・方向・区間を選ぶ。
`stopIds` はフィード内の ID を指定順に照合する。`stops` は公表名または `{id}` の順序付きリストを受け取る。
公表名は大文字小文字・空白・句読点の違いを正規化し、同じ駅に属すると公表された乗降場を親駅にまとめる。
同名の駅が複数ある場合は候補 ID を返す。`{name,near:{lng,lat,maxDistanceM}}` で確認済みの座標と許容距離を与え、
範囲内に一意の候補がある場合も選べる。別名と確認済みの駅範囲の使い方は [時刻表の経路仕様](TRANSIT-TIMETABLES.md#何が正確で何が見積りか) を参照。日付はカレンダーと運行日の例外を読む。便の停車・時刻、駅の座標、
公表形状はそれぞれの地物と属性として取り込む。同一の形状区間を使う便はその座標列を共有する。
結果は対象便の総数、通常の乗降が可能な便数、手配条件付きの便数、公表形状を照合できた便数を返す。
指定日の運行、乗降の可否と条件、線の取得、区間の照合は便の属性から個別に読める。
`gtfs-no-matching-trip` と `gtfs-shape-missing` は便の有無と使用できる形状の有無を示す。
`unresolvedRanges` に未照合の区間と停車位置が入り、`fileId` から同じ取得済みZIPを読み直せる。
出所、原本の版、ライセンス、最終更新日などは確認できた
属性を保持する。条件付き取得で残った公表線には `shapeMatches` が付き、総数と、先頭の候補の地物 ID・路線・
該当便数・共通の停車順を返す。停車順の詳細は保持した地物から読める。各候補の `composeSource` は取得済み
データセットの ID・地物 ID・版を組にしたもので、そのまま `map.compose` の `source` に渡せる。
形式の定義は [GTFS Schedule リファレンス](https://gtfs.org/documentation/schedule/reference/)。

取得後は `map.drawDataset` で表示できる。地図の説明に一つの経路を組み込む場合、`map.compose` の
`relations[]` に交通手段、`basis:"source"`、`source:{dataset,featureId?,properties?,version?}` を渡せる。
ID または属性で特定した単一の線を、指定した端点および経由順と照合して、元の区間構造で描く。
指定の交通手段は、線の属性または同じ資料の対応する便・路線から確認する。線が途切れるときは取得した部分を描き、
`routeCoverage:"partial"`、切れ目の座標、未確認の経由地を返す。概略線は凡例と破線で示す。
描画後に線の ID と版を読み戻し、描画が確認できなければ同じデータセットと版を指す `retrySource` が
返る。保存済みの版から描き直せる。時刻表からの経路計算は [公共交通の時刻表プランナー](TRANSIT-TIMETABLES.md)。

### 公開原図を GIS の入力にする

`web.browse` と `web.render` の `page.assets` は、ページに現れた公開ファイル、画像、GIS
サービス、タイルテンプレートの候補を URL と発見経路（リンク・埋め込み要素・インライン設定）で返す。`page.scripts` には実際に宣言された外部
スクリプトの URL が入る。必要なスクリプトは `web.browse {action:"open",url,assetContext}` で、
元ページを基準として静的に読む。文字列の地理資産候補が返り、スクリプトは実行されない。
この段階では実ファイル・応答の種類や利用条件は未確認。OGC のコレクションやデータファイルは
既存の取得口を使う。静的に見つからない場合は [`web.render` の通信観測](architecture/06-supabase.md#実行時の地理データを観測する) が、実際に応答した地理データの候補を同じ一覧に返す。

`web.fetchFile` の `mapSource` では公開 URL、ページの参照、会話の添付を指定する。`inspect` が返す
ページ番号、左上原点のピクセル座標系、処理解像度を `extract` に使う。解析寸法は長辺 2048 px 以下。
プレビューの寸法が小さければ座標を処理解像度に換算する。PDF は PDF.js のページビューポート、
SVG のプレビューはスクリプトを実行しない画像モードで作る。絶対寸法の指定がない SVG は
viewBox を処理解像度の基準にできる。写真等はブラウザの画像デコーダを使う。
取得済み公開原図は `sourceId` で元バイトの版を固定し、`sourceUrl` では最後に確認した版を再利用する。
`revalidate:true` は同じ URL を再取得し、`sourceSha256` または `sourceId` を併記した場合は版の一致を確認する。
添付の原本を利用できる場合は画像認識用プレビューと別に読み、その元バイトの SHA-256 を返す。
`deviceSaved:true` は、ハッシュで確認した原図がブラウザ内に保存されたことを示す。公開原図は同じブラウザで、
添付は同じタブの再読み込み後にも、`sourceId` で配信元を再取得せずに開ける。`inspect` は原図の版とページごとの
`checkpoints` を返す。`action:"resume"` に `sourceId`・`page`・`checkpointId` を渡すと、照合済み凡例、
基準点・検証点、抽出済み・未抽出区分を取得できる。登録まで済んだ記録は地物配列のハッシュを照合して復元し、
同じ版の GIS データセットが開いていれば再利用する。その ID を `data.gisExport` に使える。
`extract` に `checkpointId` を指定すると保存済みの照合凡例と、変更を指定しなかった基準点・検証点を引き継ぐ。端末への書き込みに失敗した場合は
`deviceSaved:false` または `checkpoint.saved:false` を返す。

対応点は原図ピクセルと地上の WGS84 経緯度の組。元図の投影法を指定したときはその CRS で
当てはめる。手入力のほか、`landmarks:{dataset,field}` で独立した地物名付き地点のデータセットを
指定すると対応点を推定する。同名・同位置の曖昧な候補を除外する。SVG の名前付き記号は中心座標を
読み、画像や PDF 原図の視覚読解は推定位置と記録する。検証用の地点をフィットから留保し、
自動対応点を使う場合は正の `maxErrorM` を指定する。留保点の残差は、SVG 記号、当てはめと共通の視覚読解、
手入力の根拠ごとにピクセル範囲とともに報告する。原図と地上の位置を別途確認した手入力点は
`evidence:"independent-observation"` と指定し、その点だけの RMSE を `independentlyCheckedErrorM` で読める。

`transformModel` の既定値はアフィン（3点以上）。二次補正は6点以上と、フィットとは別の
検証点2点以上を使う。`auto` は7点以上の対応点を1点ずつ留保して両方式を比較し、RMSE が2割以上減り、
最大誤差も減る場合に二次補正を選ぶ。最終検証点は方式の選択から外す。自動留保は中央と周縁に分散させ、
原図を3行3列に分けて検証点のある区画ごとの誤差と、検証点のない区画を返す。変換が折り返す場合や、
形状が対応点の凸包から外れる場合は二次補正の結果を登録しない。
残差と検証点上の測地距離による RMSE・最大誤差を別々に報告し、指定された最大誤差を超える場合は
登録を断る。原図の投影法は入力依存。アフィンの座標の約束は [GDAL のラスターデータモデル](https://gdal.org/en/stable/user/raster_data_model.html) を参照。

- `palette` は指定矩形内で凡例色との RGB 距離を測る。 `exclude` の矩形と図内凡例枠は解析範囲からくり抜き、除外画素は未観測として別に数える。色コードまたは原図の凡例の不透明ピクセルを指定できる。同距離・範囲外・非不透明ピクセルを数え、無理に
  分類しない。クラスの整数マスクは既存の 4 近傍 polygonize に渡し、穴を含む領域を原ピクセルへ戻す。
  穴や外周が画素の角で接して幾何検査に通らない場合は、原画素の列を長方形に分ける。
  分割前と同じ画素数を検査し、地物に `sourcePartition` を記録する。地図では分割に使った内側の線を出さない。
- `linework` は SVG の要素・親グループの ID や継承された塗り・線色で指定した形状を、
  親の変換を適用して読み取る。`geometry:"Polygon"` を指定した凡例区分は SVG の塗りに従って面を作る。
  PDF は線色・破線配列・線幅・塗りの有無を描画演算列から読み取る。同じ形状が複数の区分に該当する場合は保留する。
  対応範囲外のクリッピングや SVG の交差する複合輪郭などは除外数に残す。
  色で描かれた画像・スキャンの線は `rasterLinework:{maxWidthPx,minLengthPx?}` と線色または見本画素で選ぶ。
  指定幅を超える成分や短い枝は除外し、細線化した中心画素を線として保存する。地物の `sourcePixelPath` と `sourceTrace`
  から原図上の位置と来歴を読める。中断は観測のない区間として残し、理由を指定した同区分の観測済み端点間の
  `bridges` だけを、補間の地物として別に登録する。線から区域を自動的に閉じる処理は行わない。
  図内の除外枠が必要な PDF・SVG の線も、この画像経路を選べる。
- 経緯度へ変換した結果は既存の幾何検査を通す。対応点の凸包から外れる図形、抽出・除外数、
  残差を記録する。面積比較を指定する場合は、別の面データセットとの積・和を既存の幾何演算で求め、
  WGS84 楕円体面積で IoU・適合率・再現率を測る。比較用データセットの独立性は利用者・Atlas が出典で確認する。
- 結果の `quality.classification` には属性名 `classId` と、指定された全区分の ID・ラベル・色・抽出形状数・
  登録地物数、出力に現れなかった区分、分類できなかった画素・要素・描画演算を記録する。
  地点記号は `method:"symbols"` で、原図上で確認した中心画素と分類 ID を与える。同じ変換と誤差検査を経て Point と原画素を保存する。
  原図の表現 `representation` と依頼された形状 `requestedGeometry` を出力形状に照合し、点で得た成果は面を求める依頼でも部分成果として返す。
  `sourceLegend` は、説明文書内の一意な図の見出しと原図ファイルへのリンクを照合する。図の見出し
  `region.heading` から `endHeading` の直前（省略時は文末）までを読み、原図の SHA-256・ページ、
  説明文書 ID、読んだ行を保存する。リンクの対応、番号の重複・欠番、説明の切断を独立に扱う。
  原図に凡例がある場合は、`frame.bounds` と各行の `labelBounds`、`swatchBounds` を原図の画素で指定する。
  SVG・PDF で読める文字と実画素の見本色を各行に記録する。無番号・文字付きでも、枠内の全行を
  照合できれば `figure-region` を返す。図全体の分類を確認できたかは `coverage.fullFigure` に別記する。
  画像の手入力ラベルは転記として記録する。外部文書の番号付き凡例では親区分と文字付きの子区分の双方を保持し、
  指定範囲の後に子区分や続きの番号があれば、全区分が確認済みとは扱わない。
  区分境界の両側や原図の未分類域で採った `distributionChecks` は、変換後の面が指定した区分を実際に含むかを照合する。
  除外枠に落ちた検証箇所は未確認として返す。`quality.coverage.distribution` と位置誤差は個別に返る。
  `continueMissing:true` と登録済み `checkpointId` で、原図の同じ版・ページと同じ位置合わせを使って
  未完の区分だけ追加できる。原図の見本を保存したパレットでは色も引き継ぐ。
  `quality.classification` は原資料から識別した区分、今回要求された ID、地物を登録できた区分数、
  未登録の要求 ID を返す。区分ごとに原図上で分類した画素と登録地物に残った画素、
  測定できた場合は参照面との比較を載せる。
  抽出した WGS84 ベクターを `data.gis` や `map.drawDataset` に渡せる。
- `output` はデータセット ID・版・地物配列の SHA-256 を持つ。原図の版、再構成手順、参照データの版と
  地物配列を結ぶ別の SHA-256 を、地物配列そのものの SHA-256 とともに登録時の来歴にも保持する。原図 URL または添付名、取得日時、指定された権利・期間、
  凡例・ページ・対応点・変換・検査結果・カーネル版も来歴に保存する。原図の CRS を指定した場合は原図 CRS として記録し、
  当てはめに使った CRS は変換手順に記録する。
  色で分類されなかった場所や、原資料が調査していない場所を埋める処理は行わない。
- `action:"overlay"` は同じ原図バイトと保存した位置合わせで、画像の画素を持つ地理格子を登録する。
  原図の色と透明度を保持し、対応点の凸包・切り出し範囲の外と除外枠は透明にする。
  位置誤差、表示範囲、標本数、除外した標本数、凡例の未抽出区分を返す。経度の継ぎ目をまたぐ画像と対応緯度の外は拒否する。
  地図では元の画素を半透明で描く。 `draw:false` で登録だけ行い、 `map.drawDataset` で後から表示できる。
  読み取りを先行させる場合は `extract` と `draw:true` で抽出済み地物を表示し、未確認の区分は部分結果に残す。
  オーバーレイのチェックポイントから原図の版・凡例・位置合わせを再利用できる。

## 5.5 描画と分析が同じ供給元を読む — `js/gis-sources.js` (`window.IntMapGisSources`)

§5.1 の橋は**描画器が持っているものを分析へ取り出す**ものだった。ベクタはレンダラの GeoJSON ソース、
ラスターは `sampleAt()` に 1 画素ずつ。⚠ **全世界の矩形を渡したことと、元データを全件取得したことは
同義ではない**——解析の完全性は、そのレイヤーが**何を保持・取得しているか**に依存するのに、
橋はそれを述べていなかった。だから分析の結果が「世界について」なのか「いま画面に載っているものに
ついて」なのかを、読者も Atlas も区別できなかった。

`list()` / `features(id, req)` / `region(id, box)` / `acquire(id, req)` / `declare(id, decl)`。
⚠ **一覧は手で並べず数え上げる**（§5.1 と同じ規則）。

**取得はすべて `coverage` を伴う**（省略できない）:

```
{ completeness: 'all' | 'partial' | 'sample',
  reason, requested, served, count, asOf, resolution }
```

⚠ **`all` は推測からは届かない。** レンダラが 400 機を持っていることは、外から見て「世界の一覧」とも
「いまの視野ぶんを取ってきた」とも区別がつかない。だから測れないものは `partial` と**理由**を述べる
——「知らない」を「全部だ」の代わりにしない（[[intmap-coverage-counted-is-not-coverage-seen]] が
件数について記録しているのと同じ形）。`all` を出せるのは**供給元自身の宣言**だけで、今日それを
述べているのは**取り込んだファイル**（`js/map-ui.js`）——ファイルが復号した地物が全部そこに在り、
それは視野ではないから、構造として完全だと言える唯一の供給元である。
⚠ **(#R756) 「取り込んだファイルだけ」は #R756 で終わった。** レイヤーの登録が自分について述べる道と、
その宣言から供給元を作る道ができたので、`heritage` と `volcanoes` も `all` に到達する——§5.6。

⚠ **レイヤーがオフでも、答えるものからは読む。** 旧 `toRaster()` は「オフ ⇒ 値が無い」を全行に
ついての事実として断っていた。いまは試して、供給元が**答えれば**読み、答えなければ
`layer-not-visible` で断る（黙って空を返さない）。
⚠ **(#R763) ただし 1 点で全体を断じない。** 窓の中央 1 画素だけを試していたので、**日本を覆う窓の
中央は海**で、陸のデータを持つ場が「このレイヤーは見えていない」と答えていた。窓の複数箇所を試す
ようにしたが、**それでも測っていたのは「その座標に値があるか」だった**。

⚠⚠⚠ **(#R774) 試すのは「この供給元は答えるか」であって、「この座標に値があるか」ではない。**
実測（外部監査）: `[0,0]–[1,1]` の窓で**北東の 1 画素だけが値を持つ**場は、**表示 ON では読め
（100 画素を読み、有効値 1 件）、表示 OFF では `layer-not-visible` で窓ごと拒まれた**——同じ範囲・
同じ供給元・同じ問いが、**チェックボックスの状態で別の答えを返していた**。試す点を増やすのは直しに
ならない（次の隅が同じように落ちる。`.agents/rules/no-ad-hoc-hardcoding.md`）。⇒ **分けたのは
2 つの事実で、潰れていた場所は `js/map-ui.js` の `sampleAt`**——訊いた登録が null を返すと**行を
1 つも返さなかった**ので、「訊いたが、そこに値が無い」と「そもそも訊ける登録が無い」が同じ沈黙に
なっていた。いまは**訊いた登録は必ず 1 行返り**（`asked:true`・値があるときだけ `value`）、試験は
**行が返ったか**を読む。行が返れば窓を全部読み、値がどこにも無ければ **`layer-values-all-missing`**
——「訊けなかった」ではなく「そこには無い」という別の事実で、読者への文は既にある（§5.5 の拒否語彙）。
⚠ **`layer-not-visible` は、どの位置でも行が返らなかった行のために残る**（表示が ON のときも同じ
——読み終えて 1 行も返っていなければ同じ拒否になる）。**5 点すべてが投げたときは `layer-sample-failed`。**

### ⚠⚠⚠ (#R763) 表示用に整えた値は、解析用の値ではない

**実測**: 点の標本を実装している登録 **18 行のうち、数を返すものは 0 行だった。** どれも値を丸めて
単位を連結し（`「12.3°C」`・`「0.2 mm/h」`・`「1240 m」`）、`asNumber` は**セル全体が数でなければ
数と認めない**（正しい——`「12 km」` は 12 ではない）。⇒ **気温・降水・標高・NO₂・海面水温・積雪・
年間降水量・GIBS の 5 目盛り、どれも区域統計に対して `layer-values-not-numeric` を返していた。**
唯一通っていた `aod` が通っていたのは、その単位文字列が**たまたま空**だったからである。
⇒ 「区域統計の関数がある」と「内蔵の気温レイヤーで区域統計を実行できる」は別の事実で、真だったのは
前者だけだった。

**直したのは分解ではなく契約**（`parseFloat` で割り直すと、単位も丸める前の桁も分類コードも風の 2 成分も
戻らないし、`「45% (sparse → dense)」` からは数を発明することになる）:

- 登録は **`measure(lng,lat)`** で**数量**（`{value, unit}`）または**分類**（`{code, label}`）を述べ、
  `text` が読者に見せる文。**両方が 1 つの値から、1 か所で**作られる（単位は元から kind ごとに 1 度だけ
  書かれていた——新しい一覧は増えていない）。
- `sampleAt()` の行は今までどおり `value`（文）を運び、述べた行だけが `number` / `unit` / `code` を添える。
- `region()` は**その数を先に読む**。`asNumber` は**second road として残る**（文しか作らない行が裸の数を
  作っていることはあり、それを落とすのは在るデータを断ること）。⚠ **文から単位を剥がすことはしない**
  ——剥がした単位は誰も述べていない単位である。
- ⚠ **数量は上流が公表した単位で持つ。** GIBS の目盛りは読者が °F を選んでいると °F へ換算するので、
  **表示の好みが、解析の数を変えていた。**

⚠ **(#R763) 「取得に失敗した」「値がどこにも無い」「文字列だった」は 3 つの答えである。** `js/gis-raster.js`
は `failed` と `empty` を別に数えているのに、`js/gis-sources.js` が**その 1 段上で例外を握り潰して `null` を
返していた**ので `failed` は**構造として常に 0** だった。⇒ 上流が落ちた窓に対して、読者は「このレイヤーは
数値ではなく文字列を返す」という**事実と違う文**を見ていた。いまは `layer-sample-failed` /
`layer-values-all-missing` / `layer-values-not-numeric` の 3 つに分かれ、`failed` と `empty` は**重ならない**。

## 5.6 内蔵レイヤーが供給元になる — 宣言・属性条件・ページ送り（#R756）

§5.5 の契約には**入口が無かった**。`supply(id, impl)` の呼び出し元がリポジトリに 1 件も無く、
`prepare()` の 2 つの門は「実装が申告していない能力」を断るので、結果として:

- `where`（属性条件）は**アプリのどの id に出しても** `where-not-supported` で断られた
- `cursor`（続き）も同様に `cursor-not-supported` で、成功する経路が 1 本も無かった
- `declare()` の呼び出し元は取り込み経路だけで、**内蔵レイヤーは宣言を運ぶ道を持たなかった**
  ——`IntMapLayers.state()` は読者に見せる 6 欄（`id/on/label/time/source/legend`）を組み立てるもので、
  **「その供給元が何を保持しているか」はその 6 欄ではない**

直したのは 3 か所で、どれも**一覧ではなく経路**である。

1. **登録が自分について述べる。** レイヤーの登録は `holds`（関数または object）で
   `{extent, complete, viewBound, live, asOf, resolution}` のうち**述べられるものだけ**を書く。
   `IntMapLayers.declarationOf(id)` がそれを渡し、`js/gis-sources.js` の `declarationOf()` が
   `declare()` と**同じ正規化**を通す。⚠ 明示の `declare()` が優先する（取り込みは、いま自分が
   埋めたソースについて述べているから）。⚠ **述べられないものは欄を空にする**——`null` と `false` は
   別の主張（[[intmap-data-must-not-claim-an-author-it-lacks]]）。

2. **供給元は登録から発見する。** `js/gis-layers.js` の `supplierFor(id)` は、**その行自身の宣言**が
   「宣言した範囲の中を全部持っている・視野に縛られていない」と述べ、かつ実際に地物を渡すときだけ
   実装を作る。⚠ **どの id が供給元かはどこにも書かれていない**——明日登録される行は、そう述べる
   ことで供給元になる。`js/gis-sources.js` は供給元を探す唯一の入口（`sup()`）でこれを訊く。

3. **申告した能力は実際に効く。** ⚠⚠⚠ **#R783 まで、この文は描画済みの経路についてだけ真だった。**
   `supplierFor()` は**両方**の供給元について `where:true / cursor:true / limit:true` と申告する一方、
   未描画の loader 経路（`loadedFetch`）は矩形で絞るだけで条件・件数・位置を適用せず、
   しかも `coverage.filteredBy` は `'supplier'` と述べていた（3 行 v=1,2,3 で実測: `where v>=2` →
   `1,2,3` ／ `limit 1` → `1,2,3` かつ `next:null` ／ カーソルは読まれず）。**絞られていない答えに、
   絞ったという記録が付いていた**のが 3 つのうち最悪だった。
   ⇒ 直したのは**道が 2 本あったこと**で、`if` を 3 つ足したのではない——`pageOf()` が条件・カーソル・
   件数・`available` / `complete` / `next` の**唯一の実装**で、両経路がそこを通る。`filteredBy` は
   **実行した側の申告**から取る（「要求された」からは導かない）。
   ⚠ **カーソルは問いとデータに結び付く**（`<layer>@<sig>@<offset>`。`sig` は窓・条件・時刻と、
   順序どおりの答えの digest）。一致しないものは `bad-param` ＋ `detail.reason`
   （`query-or-data-changed` / `cursor-of-another-layer` / `cursor-not-recognised` / `past-the-end`）で
   断る。⚠ digest は同一性の証明ではなく「**認識できるものを断る**」ためのもの。
   ⚠ **`canSample()` は表示状態を読まない**（#R783 まで実質 `state.on` だった＝非表示が「能力が無い」
   になり、表示中は「数値サンプラーが在る」の証明にならなかった）。4 つの事実は別々に読める
   ——`samplingOf(id)` の `capable`（**測定値**。未測定は `null`＝候補）/ `door` / `visible` と、
   `js/gis-sources.js` の `list()` が運ぶ `sampling.prepared`（`needsVisible` の三値をそのまま）。

   供給元が申告するのは `where` / `cursor` / `limit` で、`fields` は
   申告しない（射影は `js/gis-sources.js` が 1 か所でやる）。⚠ **演算子の語彙は `js/gis-ops.js` の
   `filter` op が正本**で、この実行器が持たない名前は**名前を挙げて断る**（黙って false にしない）。
   ⚠ 意味が離れないことは主張ではなく**計測**である: `tests/r754-gis-supply-checks` ④ が
   9 演算子と空セルを**両方の実行器に通して同じ行**を要求する（同期の扉は出荷済みの契約なので、
   非同期の `ops.run('filter')` へ行を流すことはできない——だから等価性を測る）。

いま宣言している行（#R756 時点・**表ではなく実測の記録**）:

| レイヤー | 述べていること | 根拠 |
|---|---|---|
| `heritage` | `complete:true` / `viewBound:false` / `live:false` | 同梱文書の全地点を `whs-src` に書く。絞り込みは paint 側 |
| `volcanoes` | `complete:true` / `viewBound:false`（`live` は述べない） | `data/volcanoes_gvp.json` 全件。⚠ 観測所の状態は同じ地物へ更新されるので「更新されない」とは言えない |
| `aircraft` | `complete:false` / `viewBound:true` / `live:true` | 地図に載っているのは GPU cloud の在庫（`world` と**カメラ矩形**の `view` で満ちる）。行は `IntMapAviation.snapshotFor()` を読む |
| `ships` | `complete:false` / `viewBound:true` / `live:true` | AIS の購読も中継も**カメラの bbox** を運ぶ |
| `pharma` | `complete:true` / `viewBound:false` / `live:false`（#R759） | 同梱の配列を丸ごと `ph-src` に書く。bbox・上限・ズーム・視野が読み込み経路に 1 つも無い |

⚠ **#R759 は 30 の登録行を全部読んで、この 5 行以外は述べられないことを実測した。** 内訳は
**地物を持たない 17 行**（ラスタ／タイル／点の標本だけ。`featuresIn` が無いので `holds` を足しても
供給元にはなれない）と、**読み込み経路に絞り込みが実在する 8 行**——カメラ矩形（`webcams`・
`datacenters`）、件数上限（`webcams` は 1500・`earthquakes` は 2000）、下限マグニチュードと時間窓
（`earthquakes` の `4.5_month`）、provider ごとのページ取得と実行時の打ち切り（`radiation`）、
時間窓と病原体の絞り込み（`outbreaks`）、読者が選んだ群だけを保持する（`satellites`）、
非表示なら空を書く（`news`）。⚠ **「宣言が足りない」のではなく、上流の実態がそうなっている。**
一律に `complete:true` を足すことは、この層が測るためにある主張を偽ることになる。

⚠ **供給元の採用は時点に依存した。** `supplierFor()` の 2 つ目の条件は「実際に地物を渡すか」で、
`_srcFeatsIn` は**レイヤーがまだソースを作っていないと `null`** を返す。⇒ **一度も点けていない
レイヤーは、宣言していても供給元になれなかった**（取得は `layer-not-sampling` で断られた）。

⚠⚠⚠ **(#R763) その扉ができた。** 依存していたのは**データではなく描画**である——`heritage`・
`volcanoes`・`pharma` はどれも同梱文書を fetch してレンダラのソースへ書くだけで、fetch に地図は
要らない。足りなかったのは、その fetch を**ここから訊けること**だった。

- 登録が **`load()`** を述べる（「頼まれたら、描かずに自分の保持を全部渡せる」）。`IntMapLayers.loaderOf`
  がそれを渡す。⚠ **一覧はどこにも無い**——述べた行が、述べたことによって読めるようになる。
- `supplierFor()` は、地物を渡せない行に loader があれば **非同期の供給元**（`sync:false`）を組み立てる。
  ⚠ **`sync:true` を名乗らせない**——同期の扉がそれを呼ぶと fetch を投げて答えを捨てる。
- だから **`acquire()` に呼び手ができた**。それまで `js/` からの呼び出しは **0 件**で、非同期の半分は
  配線だけで通電していなかった（[[intmap-wiring-complete-is-not-wiring-live]]）。`js/gis-layers.js` の
  **`acquireDataset()`** がその扉で、`js/gis-atlas.js` はこちらを使う。⚠ `toDataset()` は同期のまま
  （パネルが await 無しで呼ぶ出荷済みの契約で、対称性のために壊すものではない）。両者は**同じ要求を
  組み立て、同じ登録へ渡す**。
- ⚠ **範囲の判定は 1 つ**（`IntMapLayers.narrow`）。loader 経路が自前の判定を持てば、同じ依頼が
  「いま描かれているか」で違う行を返す。
- ⚠ **どの種類の行かも、描画に訊いていた。** `list()` はレンダラの source から id を取るので、描かれて
  いない行は `grid` に落ち、`acquire()` がその分類で分岐して**地物の依頼を region() へ送り**「幅が
  無い」と断っていた。いまは **供給元が地物を渡せるかどうか**で決める。
  ⚠ **供給元を持たない行も同じ問いで分ける。** 地震・船舶・航空機・ニュース地点のように地物を渡すが
  供給元を持たない行は、描かれていない間 `grid` に落ちていた。いまは **登録が持つ扉**（`IntMapLayers.payloadOf`：
  `featuresIn` / `load` だけなら `features`、`measure` / `sampleAt` を持てば値）で決め、描かれていない
  地物の行は「幅が無い」ではなく名前の付いた拒否（表示が要る）で返る。
- **窓ごと答えられる行は、その扉を登録で述べる**（`region`。`IntMapLayers.regionOf`）。`supplierFor()` は
  それを `supply({region})` の供給元にし、`region()` は画素ごとの歩きではなく**1 回の依頼**で窓を埋める。
  Open-Meteo を読む 8 行（気温・海面水温・風・降水・積雪・エアロゾル・NO₂・CO）は位置の列を 1 本の URL に
  まとめて訊く（1 依頼 100 位置。URL 長の上限であって答えの上限ではない）。⚠ **自分の場（描画中の ECMWF の場）を
  先に読む**——`measure` と同じ順で、上流へ行くのはそれが答えない画素だけ。⚠ **読めなかった塊が 1 つでも
  あれば窓ごと拒む**——失敗した画素を「値が無い」と並べない。実測（2026-11-16）: 表示していない気温の
  16×16 窓は、画素ごとの経路で 30 秒に 91 依頼・未完、この扉で **3 依頼・約 5 秒**。
- **人口は `layer:population`**（`js/population-grid.js`）。WorldPop 1 km（2000〜2020・CC BY 4.0）を WorldPop の
  ArcGIS 画像サービスから窓ごとに GeoTIFF で読み、各セルの人数をその 30″ セルの地面の面積で割った **人/km²** を
  返す。帯は `quantity`（density）を述べるので、区域集計は `total:"areaIntegral"` で人数になり、素の `sum` は
  `summing-a-density` で断られる。年は要求の `time`（省略時はサービスが述べる最新年、答えが名乗る）。
  ⚠ 「人口密度（グリッド）」の地図レイヤーは **GPW の画像**（GIBS）で値を持たず、別のデータである。
  実測（2026-11-16・東京中心部 1,085 km²・2020）: 60×42 で 12,925,966 人、240×168 で 12,947,591 人。

⚠ **ページの継ぎ目は「重複も欠落も無いこと」で測る。** `next` は**終わりのときも `null` として
在る**（欄が在ること自体が「継続について述べた」）——欄が無いのは `continuation-unstated` であって
「これで全部」ではない。

### 5.6.1 ⚠⚠⚠ 「引数が在る」と「その条件で取れる」は別の主張である — 取得の実行計画

取得の契約は窓・期間・属性条件・列・件数・位置を**名乗れる**が、相手がそれを**実行できるか**を
決めていたのは 1 か所（`where` を誰も名乗らなければ断る）だけだった。だから**窓は出せるが絞り込めない
供給元**に対しては、要求全体が断られた。

- **`plan(id, req)` が、何も取らずに「どの条件がどこで効くか」を述べる。** 上流で実行される条件と
  後段に回る条件、道（`supplier` / `renderer`）、段（`stages`）、そして**答えになりうるか**
  （`satisfiable` / `why`）。
- **`acquirePlanned(id, req)` がそれを実行する。** 後段が在るなら前段は**窓を取り切って**いなければ
  ならないので、⑴ 供給元自身の継続（cursor）で送り、⑵ 上限に cursor が無ければ**窓を四分木で割り**、
  ⑶ どちらでも端に届かなければ **`plan-unsatisfiable` で断る**。
  ⚠⚠⚠ **上限で切れた頁を濾したものは「条件を満たした検索」ではない**——「取れた分のうち条件に合うもの」は
  実データの上の実在の数だが、訊かれたことへの答えではない。
  ⚠ **繰り返しは観測した事実の後だけ**（渡された cursor、上流が述べた件数に届いていない受領）で、
  毎回**違う問い**を出し、回数は記録（`plan.run.requests` / `windows` / `duplicates` / `dedupBy`）に残る。
  既定の問い合わせ予算は 64（＝四分木で深さ 3。呼び出し元が `maxRequests` を述べればそちら）で、
  ⚠ **使い切っても黙って切らず `plan-unsatisfiable` として述べる**。
- **後段のフィルタはここに書かない。** 比較の意味の正本は `js/gis-ops.js` の `filter` なので、答えは
  **`kind:'staged'`** で返る——「窓は取れた。条件はまだ実行されていない」であって答えではない
  （`coverage.wherePlan.pending` に何が残っているか、`coverage.reason` は `where-pending-post-stage`）。
- **走らせるのは `js/gis-layers.js` の取得の扉**（`acquireDataset()`）。⚠ **`staged` は読者にも Atlas にも
  出ない**——窓を一時登録して `IntMapGisOps.run({op:'filter'})` に通し、作業用の記録は両方とも消す
  （読者が再生できるのは「この範囲の・この条件の・このレイヤーを取り直す」であって、途中の記録ではない）。
  ⚠ **解消した理由は消さずに「解消した」と述べる**（`wherePlan.executed` / `executedBy` / `resolved` /
  `resolvedBy`。消すと「後段が無かった」と区別がつかない）。
- **`coverage.answeredBy` がどちらの道で答えたかを必ず述べる**（`supplier` ＝ その店の保持から／
  `renderer` ＝ **描画器がいま抱えているもの**から）。⚠ **これは判定ではない**——完全で視野に縛られないと
  述べた行なら描画器の答えでも構わない。判定は `coverage.reason` の側にある。
- **`analysis:true`** は「この取得は**測定**である」という、呼び手にしか言えない陳述。母集団がカメラで
  決まる答え（`supplier-view-bound`・`indistinguishable-from-view`・`declaration-unconfirmed-by-view`・
  `extent-undeclared`）は `renderer-view-dependent` で断る。⚠ **委譲の道は消していない**——この app の
  ほとんどの行が通る道で、断るのは「測定の母集団としては」だけ。語彙は `viewDependentReasons()`。
- **能力は申告と実測の両方がある。** `capabilitiesOf(id)` が**登録と宣言から導く**申告
  （`offscreen` / `window` / `time` / `conditions` / `boundedEnd` / `stableId`。⚠ **一覧は無い**——
  登録されていることによって能力を持つ）、`measureCapabilities(id, opts)` が**呼び手と同じ扉を通して
  測り**、`auditCapabilities(id, opts)` が食い違いを名指す（`claimed-not-observed` /
  `observed-not-claimed`）。⚠ **3 値のまま**で、`null`（測っていない・測れなかった）は `false` に
  畳まないし、`null` はどちらとも食い違わない。
- ⚠ **`plan-unsatisfiable` と `renderer-view-dependent` は、出荷済みのどの操作からも到達しない**
  （`where-not-supported` がそうでないのと同じ）。**読者向けの文は先に書いてある**
  （`js/gis-panel.js`。文が無い拒否コードを作らない、という §2.2 の規則）。

## 5.7 取得の前に何が選べるか — `describe()`（#R783）

⚠⚠⚠ **取得後の記述のほうが、取得前の記述より厚かった。** `datasetRow()`（取得後）は属性の型・
min/max・単位とその著者・時刻・CRS・バンド・格子・被覆・鮮度・出自を渡す一方、`mapRows()`
（取得前）が渡していたのは **`ref` / `label` / `geometryType` / `count` / `samplable` の 5 欄だけ**で、
**何の量か・どの時期か・どの範囲か・どの解像度か・どの条件で検索できるか**は 1 つも渡っていなかった
（うち 4 つは**ゼロ**）。⚠ しかも `toRaster` は幅と高さの無い呼びを `raster-sample-needs-window` で
断るので、**見せていない数を要求していた**。

⇒ `describe(ref)` が、供給元が既に持っている答えを**訊いて**投影する（新しいカタログを手書きしない）。

- **25 slot を宣言**し、各 slot は **stated / undeclared / notApplicable のどれか 1 つに必ず入る**
  ——空欄は存在しない。主題名は slot 名から**導出**する（2 つ目の一覧を作らない）。
- 値は 1 つも手書きしていない: `declarationOf` / `supplierOf` / `conditionOps` / `acquireFields` /
  `samplingOf` / `state` の答えそのもの。⚠ 単位は**取得前には誰も述べていない**ので
  `unit-stated-only-by-the-samples` として沈黙する（label から推測しない）。
- 一覧は `layers.sources()` ∪ `sources.list()` の**和集合**——描かれていない行も出る。
  ⚠ 登録が 1 つ増えた日に**自動で現れる**ことを検査が測る（一覧が手書きでないことの証明）。
- **標本の 4 欄**（`sampleCapable` / `samplePrepared` / `sampleAvailable` / `sampleVisible`）が
  §5.6 の 3 で述べた 4 事実を運ぶ。⚠ `samplable` は消していない。⚠ 未測定を `false` にしない。
- hot path は分離してある: 参照の解決と薄い拒否は記述の組み立てを払わない。
- **25 番目は `query.capabilities`**（#R819）——`js/gis-sources.js` の `capabilitiesOf()` が登録と宣言から
  **導いた申告**を、丸ごと運ぶ（この扉は能力の表を持たない。⚠ **申告であって実測ではない**——実測は
  取得を伴うので、目録を作ると地図上の全供給元が fetch することになる。実測の扉は
  `IntMapGisAtlas.capabilities(ref, opts)` ＝ `auditCapabilities()`）。

## 5.8 画面の無いところで同じ GIS を動かす — `makeGisRuntime()`（#R783）

この層が**所有していない**外部依存は 6 つだけだった（`IntMapGeodesy`・`IntMapLayers`・
`IntMapGeoEngine`・`GeoJSONUpload`・`IntMapLang`・`IntMapHost`）。⚠ **本当の欠陥は組み立て側**で、
`js/gis-core.js` の 1 行目が無防備な `window.IntMapModules = …` だったため、**15 モジュールのうち
この 1 本だけが Node から import すらできなかった**——何が・どの順で mount されるかを決める
ファイルが、画面の無いところから測れなかった。

- `makeGisRuntime(deps)` が**同じ `mount()`** をブラウザ入口と共有する
  （**Atlas 用 GIS と外部 AI 用 GIS を別に作らない**）。
- `EXTERNALS` が借り物の全一覧で、各項に**読み手の file:line** を書く⇒誰も読まない依存名は書けない。
- モードは 2 つ。差は**供給者の性質**だけ: `externals` 無し＝生きた scope（**ブラウザ経路は不変**）、
  `externals` あり＝**閉じた集合**で、渡していないものは `scope` に偶然載っていても使わない
  （`scope-carries-uninjected`）。required 欠落は `dependency-missing` が名前・global・用途を述べる。
- mount のあと **15 の global が同一オブジェクトとして見えるか照合**する
  （`kernel-not-reachable`）。⚠ published と述べられていることを信じない。
  ⚠ **公開したものは照合したものより 1 つ多い**（`IntMapGisPanel`）——今日まで照合に入っておらず、
  いま入れるのは**通っている mount を落としうる新しい経路を足す**ことになる。ただし**解放のときには
  外す**（置き去りの名前は、次の組がこれから置く名前である）。
- ⚠ **拒否が scope を置き去りにしてはならない**: plan → 検査 → install → mount の順で、
  mount が失敗したら install を巻き戻す（初版は据えてから断っていて、次の呼び出しが
  **自分の作った状態を理由に**断られた）。
- 二度目の呼びは**同じ組**を返す（`reused: true`）。以前は 2 回呼ぶと registry が 2 つできた。

#### 5.8.0 ⚠⚠⚠ 1 枠ではなく、名前を持った実行コンテキストの表（#R819）

#R783 が持っていたのは `let MOUNTED = null` の **1 枠**で、同じ realm に 2 組目を渡す呼びは
`scope-conflict` で断られた。⚠ **その拒否は今も正しく、1 ミリも緩めていない**——カーネルは互いを
**裸の global 名**で解決するので、1 realm に 2 組あれば 1 つの名前の下に registry が 2 つ在ることになり、
データセットの id は片方でしか解決しない。欠けていたのは**その周り**だった:
1 枠は 2 つを**持てず**、組んだものを scope から**外せず**（＝拒否が終身だった）、
拒否は**誰が持っているか**を言わなかった。

- **`mount(scope, HOST, CONTEXT)`** が第 3 引数を取り、組んだものが自分の居場所を 2 か所で名乗る:
  `API.context` と、scope 自身の **`window.IntMapGisContext`**（他の名前と同じように**照合される**）。
  ⚠ **これは 2 本目の解決経路ではない**——どのカーネルもこれを読まないし、読ませない。
- **`makeGisRuntime.contexts()`** が生きている組を並べ、各項が **`ambient`**（この realm の scope が
  公開した名前を全部**この組の実体に**解決するか）を**測って**答える。⚠ 信じるのではなく測る。
- **`makeGisRuntime.release(ctx)`** が組を scope から外す。外すのは**この組が置いたものだけ**で、
  所有は名前ではなく**同一性**で確かめる（別の誰かのものになった名前は `keptForeign` として述べ、
  消さない）。⚠ **外す一覧は `mount()` が照合した一覧そのもの**（写すと 16 本目を置き去りにする）。
  ⚠ `IntMapModules.gisCore` は残す——**組み立て器の扉**であって、この組のものではない。
- `deps.contextId` で名前を付けられ、埋まっていれば **何も書く前に** `context-id-taken` で断る。
- ⚠⚠⚠ **1 realm に 2 組を同時に ambient で持つことは、今もできない。** 2 つ目は**2 つ目の realm**に
  住む: `workerSource({coreUrl})` が**何も無い realm で走る module の本文**を作り（供給元の
  ファイル名は `EXTERNALS` の表から導き、2 本目の一覧を持たない）、`serve(port)` が向こう側で
  **組み立てて経路（path）で呼びを受け**、`attach(port)` がこちら側の取っ手になる。
  渡るのは構造化複製できる素の記録だけで、渡れないものは **`result-not-transferable`** として
  **「呼びは実行された」と一緒に**断る（データセットはその realm の生きた object なので、
  外からは**識別子で**指す）。⚠ **どの message にも返事がちょうど 1 つ**（解放されたジョブの
  待ち中の呼びを含む）——返ってこない呼びは、済んだ仕事を読者にもう一度やらせる形そのもの
  （`.agents/rules/one-pass-or-a-reason.md` §2-2）。
- ⇒ **次の一歩**は、カーネルが裸の global を読むのをやめること。そのときに読む先として、
  `IntMapGisContext` は**既に述べられた場所**として在る。

同じ実行コンテキストの独立ジョブは、属性・座標・索引・候補・出力・転送を見積もってメモリを予約する。
空きができるまで待ち、待機中の取消はキューから直ちに取り除く。実際の結合出力が予約を超える場合は追加の空きを確認する。
転送用ペイロードも専用の枠を得てから作る。計測するときは `stats.jobMemory` で予約の内訳と待機時間を読める。

実行場所ごとの取得形式と範囲、`strict` と意味検査のみの実行可否は `gis.flow.executionOf` が宣言する。Atlas の地理分析計画は宣言を取得条件と照合し、個別のデータの存在や範囲は取得元の観測として扱う。サーバー GIS はインライン・HTTPS・ジョブ出力の GeoJSON 全体を受け取り、演算に `strict:true` が指定されたときは登録した入力の意味上の警告を検査する。受け取った入力の出典は派生結果にも引き継ぐ。

Atlas の永続ジョブで渡す FeatureCollection は、GeoJSON 外部メンバー `intmap.dataset` に、列とその単位・数量の宣言、CRS、時点、演算の来歴、祖先の仕事と版を持つ。分割された成果物では FeatureCollection のヘッダーに同じ宣言を保存する。受け取った headless GIS はその宣言をレジストリに戻し、次の演算が単位や時点を読めるようにする。点バッファ、属性フィルター、空間述語、空間結合と区域別のベクトル集計は左入力を版付き部分から読み、全体の属性名を使って条件を検証する。空間結合と区域別集計は同じ版の右入力全体を使うため、区域をまたぐ相手も通し実行と同じ順序で評価する。時間軸を行から検証する処理や、両側の全体関係が必要な演算は通常の実行経路を使う。

分割された二項演算では、実行中のリース内で検証済みの右入力を一度登録し、作成した索引を各左部分で再利用する。終了・一時停止・失敗時には登録と索引を解放する。右入力が先行ジョブの成果物であれば、その識別子と版を実行記録に残す。

範囲の形が成果物に不要で、測る意味が地物同士の距離なら、`relate` や `spatialJoin` の `nearer-than` で直接候補を絞れる。
表示用の範囲や区域の面積を求める場合は形状が必要になる。計画時に GIS のデータセット情報から行数、保持されている座標数、
範囲読み取りの可否、格子セル数と帯数を参照できる。

独立計算ワーカーが `duckdb-spatial` を提供している場合、Atlas の永続ジョブから GeoJSON をネイティブ DuckDB Spatial の `SELECT` に渡せる。`input_N_geo` は元の行番号・地物 ID・属性・生の幾何・計算用 GEOMETRY・幾何の状態を持つ。成果物には CRS、元 CRS、時点、列の意味、入力の来歴、幾何の状態別件数が残る。空間関数の計算モデルは入力座標上の平面で、地球上の測地距離は GIS の経路で求める。大きな返値は `outputs` で NDJSON を一つ指定する。1 回の転送上限を超える場合は安定したキーで照会を分ける。

### 5.8.1 manifest v2 — 「辿れる」を欄の有無で言わない

`manifestVersion` が 2 になった。既存（レシピ・エンジン版・取得条件・指紋・gaps）は**そのまま**で、
足したのは「**後から本当に取り出せるか**」:

- `trace.data` は `recipe` / `recipe-inputs-missing` / `body` / `body-unverifiable` を**導出**する
  ——レシピの入力が**この文書の中に実在するか**を照合して決める（欄の有無ではない）。
- `trace.retrieval` は再取得の参照そのもの（op は実引数＋期待指紋、取得レイヤーは `reacquire` と
  `acquiredAt`）。⚠ **時刻で変わるレイヤーは取得時の本体を保つ既存方針のまま**で、本体が manifest に
  入らないことを `inThisDocument:false` / `keptBy` が明言する。
- `trace.environment` は `recorded` / `partly-recorded` / `not-recorded` / `not-computed-here`。
  `environment.statesNoVersion` は**載っているのに版を黙っている module**（版の帳簿からは原理的に
  見えない）。
- `traceability.blockedBy` が**空であること**が「辿れる」であって、欄が埋まっていることは代わりに
  ならない（[[intmap-data-must-not-claim-an-author-it-lacks]]）。
- `verify()` は環境の脚も答える。⚠ 「測れなかった」を「同じ」と言わない。

## 5.9 幾何の妥当性は 3 段である（#R783）

⚠⚠⚠ **`MultiPolygon` の妥当性を、誰も全体について検査していなかった。** `validate()` は各 Polygon を
順に `checkPolygon()` へ渡すだけで、**パート同士の重なりも包含も見ていなかった**——単体で有効な正方形
2 つを一部重ねれば `valid:true` が返った（OGC の妥当性は構成要素の内部が重ならないことも要求する）。

⇒ **座標・環 → 1 パート内 → パート間**の 3 段に分け、第 3 段だけが `MultiPolygon` の枝から呼ばれる
（走査も判定も二重に持たない）。理由コードは 3 つ: `parts-overlap` / `part-inside-part` /
`part-duplicates-part`。

- 判定は ⑴ 外接矩形の掃引で足切り ⑵ **横断的**な交差（「触れたか」は別の問いなので分ける。接触が
  通過と読まれない） ⑶ 走査線で求めた**内部の点**（⚠ 頂点は境界上なので判定できない——外接した
  菱形が実測で無検出だった） ⑷ 方向は包含判定で、**相手の穴が自分の中にあるなら包含ではない**。
- `repair()` はパート間の問題を `union` で解決し、`resolved-part-overlap` などを `changes` に残す。
  ⚠ 直せないときは `remaining` が述べる（黙って `valid` を返さない）。
- `simplify()` は同じ 3 段で自分の答えを測り、落第させた環（またはパート）だけを許容を下げてやり直す
  （§2.5.6）。不正な入力は単純化せず `geometry-invalid` で断る。
- ⚠⚠⚠ **「既存の正常データを落第させていないか」は、実測では逆だった。**
  `data/ecoregions_2017.geojson`（635 MultiPolygon / 87,783 パート）のうち **126 件が本当に
  パート間の欠陥を持ち**、独立した sweep-line（Martinez–Rueda）が **568/568 を裏付けた**
  ——交差面積が小さいパートの面積と完全に一致した＝同じ地面が二度入っている。
  ⇒ 不変条件は件数ではなく**別の engine との一致**にした（誤検出 0・見落とし 0・分類の不一致 1）。
  ⚠ 追った 2 件の不一致は**閾値ではなく判定**を直した（面積を持たないパートを比較から外す・
  包含に穴の条件を足す）。
- 性能: 全レコードの validate 218ms → 783ms（≈6.4µs/パート）。全対が重なる 400 パートでも 4ms。
- ⚠ **データセット全体の位相（地物同士の重なり・区域間の隙間）は、ここでは答えない。** 主題が違う
  ——それは**地物コレクション**の性質で、全地物と共有の精度モデル、そして**誰かが述べた許容幅**が要る
  （市区町村界の 1µm の隙間は書き出した float64 であって世界の穴ではない）。この 3 段の扉は幾何 1 つを
  取るので、ここで答えれば許容幅を発明することになる。⇒ **4 段目は §5.9.2 の `coverage()`** で、
  そこでは集合と、呼び出し元が述べた条件と許容幅を取る。

### 5.9.1 ⚠ 経度の枠を合わせる関数が、渡されたものの深さを決めつけていた

`alignTo` の `lonRange` は引数を「環の配列」と決めつけていたが、`boolOpR` / `unionR` / `bufferKmR` の
**3 経路が multi（パートの配列）を渡す**。⇒ 範囲が `null` になり、**1 周ずれた枠で書かれた 2 つの
図形の boolean が常に空**になっていた。⚠ 直したのは呼び手ごとの分岐ではなく**値に付けた規則**
（位置は数の配列、それ以外は何かの配列なので深さは値自身が答える）。
⚠ 実測: 120 地物 × 720 回答のうち動いたのは 15 件で、union は**面積が完全同一**（書き方だけ変わる）。
値が動いた buffer の 1 件は**旧値が幾何的に不可能**だった（周長 6,921km に 5km の縁で 63,867km²、
上限は 34,603km²）。

### 5.9.2 ⚠⚠⚠ 4 段目は「この幾何は幾何か」ではなく「この区域群は区分か」（#R819）

`validate()` の 3 段（位置・1 パートの環・MultiPolygon のパート同士）は**1 つの幾何**についての問いで、
自分の註で 4 段目を**別の主題**として名指していた——地物どうしの重複・区域間の隙間・共有境界の不一致。
**それぞれ単体で完全に妥当な 2 つの市区町村**が 1 ha 重なっていれば、両方に結合した人口はその 1 ha の
人を 2 回数える。この app には、それを訊ける口が 1 つも無かった。

`IntMapGisGeometry.coverage(features, opts)` がその 4 段目である。

- ⚠⚠⚠ **重なりは自動的に誤りではない。** IntMap は**わざと**重なる集合を描く——歴史層で同じ土地を
  主張する 2 者は**係争**、2 つの出典の同じ場所は**重複**、2 つの測量の継ぎ目は**継ぎ目**で、
  機械にこの 3 つは区別できない（`.agents/rules/historical-verification.md` §2-5）。だから**条件は
  呼び出し元が述べる**: `forbid`（見つかれば findings、集合は conform しない）/ `report`
  （測って幾何を返すが conform する）/ `allow`（そもそも計算しない＝既定）。何も主張していない呼びは
  **空虚な `conforms:true` を返さず** `coverage-nothing-asked` で断る。
- **答えは件数ではなく幾何。**「重複が 3 件」は読者をどこへも連れて行かない。各 finding が
  重なった多角形・隙間の多角形・合っていない線を [-180,180] の GeoJSON で持つので、
  `coverage` → `area` / `difference` / 描画が 1 手でつながる。
- **測るもの**: `overlaps`（対ごとの交差。触れているだけの組は交差が空なので出ない）/
  `gaps`（**集合の和集合の穴**）/ `uncovered`（`cover` で述べた範囲 − 和集合）/
  `edges`（PostGIS の `ST_CoverageInvalidEdges` に当たる——一方の辺がもう一方の辺に**沿って**いながら
  同じ辺ではない。読者が手で見つけられず、再ノード化のたびに境界が動く欠陥）。
- **許容幅は 2 つとも km の距離で、2 つとも呼び出し元のもの**（既定 0 ＝書かれたとおりに測る）。
  隙間は「半分の幅で侵食して何も残らなければ許容」（＝その直径の円が入らない＝**細い**）、
  `edgeToleranceKm` は**2 つの境界が同じ境界を述べているとみなす距離**であって、単なる大目に見る幅
  ではない。⚠ 測るのは**測地距離**であって度ではない（度の許容幅は 60°N と赤道で別の距離になる）。
- ⚠⚠⚠ **修復は提供しない。これは省略ではなく決定である。** どの直し方も**データについての主張**を
  要する——隙間をどちらの隣に飲ませるか、重なった 1 ha はどちらのものか、2 つの頂点のどちらが
  測量値でどちらが滑りか。`repair()` は**頂点を動かさないことだけ**を許されており、どれも当てはまらない。
  だから findings は**幾何として**返り、読者が自分の規則を既存の op（`difference` / `union`）で当てる。
- ⚠ **実測された限界: 両端がつままれた薄片は `gaps` では出ない。** 隣が共有辺を自分の地面に 5.6cm
  食い込ませて引くと、誰のものでもないレンズができる——が、2 つの境界がその両端で**接する**ので、
  sweep-line は和集合を「2 点で触れる 2 パート」として返し、内側の環はどこにも現れない。
  囲い枠との差でも出ない（レンズはその 2 点を通って外側とつながっている）。⇒ **その形は
  `edges` が、呼び出し元が述べた照合距離で見つける。⚠ `gaps: 0` を「隙間なし」と読ませないこと。**
- ⚠ **継ぎ目は対ごとに揃える**（最初の 1 つに全部を揃えると、世界規模の集合で丸め境界の両側の隣が
  1 周分離れる）。揃え損ねは finding を**落とす**ことはあっても、作ることはない。
- **op としても登録されている**（`coverage`）ので、読者と Atlas が訊ける。所見は**行 1 本**で返り、
  その幾何は次の op にそのまま渡せる（`_coverage` ＝種別／`_coverageOf` ＝**添字ではなく身元**で
  名指した元の地物／`_coverageTolerated`／面を持つ所見には `_areaKm2`）。
  ⚠ **訊かなかった条件は `resolved.coverage` に残る**——「何を訊いたか」の無い 0 件は読めない。
  ⚠ **拒否はカーネルの綴りのまま上がる**（同じ 1 つの事実に 2 つの綴りを作らない）。

## 5.10 誤差は面と場所で桁が違う — 測って申告する（#R783）

⚠⚠⚠ **操作ごとの計算面は宣言されていたが、誤差範囲は誰も測っていなかった。** 実測（地面＝WGS 84 に
対する相対誤差）:

| 条件 | 面 | 面積の誤差 | 長さの誤差 |
|---|---|---|---|
| 35°N の 1° 方形 | EPSG:3857 | **+51.2%** | +23.3% |
| 60°N の 1° 方形 | EPSG:3857 | **+311%** | +103% |
| 84°N の 1° 方形 | EPSG:3857 | **+10744%** | +943% |
| ゾーン 2 つ外 | UTM 54N | **+19408%** | +2326% |
| 35°N の 1° 方形 | 球面（既定） | 0.0039% | 0.22% |
| 35°N の 1° 方形 | UTM 54N | 0.033% | 0.016% |

- ⚠ **`areaScale` はその面自身の台（datum）に対する比**で、4 面のうち 2 面は球面の上に描かれている。
  誰も測っていなかった台の項は、アプリの球面で赤道 **+0.449%** / 60°N **−0.577%** / 84°N **−0.881%**。
- ⚠ **`exact: true` は「その面の台に対して」の主張だった。** Mollweide は自分の球面上で厳密な等積だが、
  地面に対しては台の項ぶん外れ、長さは **2.9〜113%** 外れる。
- ⚠ **長さの誤差の主項は投影ではなく辺の規則**（頂点間を平面上の直線で結ぶ）で、Tissot の数値には
  原理的に見えない。⚠ **球面の面積と球面の長さは、同じ辺を別の曲線として読んでいる**
  （面積は (λ, sinφ) の台形、長さは大円）——60°N で 1,000km 辺の三角形は **3.3%**、5,000km 辺で
  **5.1%** 食い違う。⇒ 辺の規則は**面ごとではなく測る量ごと**に持たせた。
- `certify(surface, data, opts)` が `bound`（投影の Tissot × 台の比）/ `checked`（独立参照との実測）/
  `within` / `worst` / `blocked` / `verified` を返す。参照は WGS 84 の閉形式と Vincenty 逆解で、
  **測る対象の外にある**（テスト側の Gauss–Legendre 重積分と子午線弧の求積が反証できることも測った）。
- ⚠ **`tolerance` は呼び出し元が述べる要求**で、満たせないときは**数を出さず**
  `crs-accuracy-outside-tolerance` と**満たせる面の一覧**を返す。⚠ これは上限ではなく**経路**である
  （`CONSTITUTION.md` §5）。述べなければ何も拒まない。
- 数を作らない条件: 日付変更線を跨ぐ環（`crs-plane-seam-crossed`。外接矩形では見えないので**データの
  辺**に訊く）／ほぼ対蹠の区間（Vincenty が収束しない＝`crs-reference-unavailable`。「確認できなかった」を
  「一致した」にしない）／面積の図形が無い点（理由の無い false を作らない）。
- ⚠ **`bound` は保守的な区間積**なので、実際より厳しく拒むことがある（767km の UTM で実誤差 4e-5 に
  対し bound 1.2e-3）。同位置での同時評価は次の回の仕事。
## 5.11 アプリの外のデータを探す — `js/gis-remote.js` (`window.IntMapGisRemote`)

読む扉は別にある（`url:` の COG＝`js/gis-cog.js`、`ogc:`／`stac:`＝`js/gis-ogcapi.js`）。`catalogue()`（§5.4）が列挙するのは
**このアプリが持っているもの**で、「その場所・期間のデータは世界のどのコレクションに在るか」という**最初の問い**に答える手が無かった。
この層はそれだけを担い、データそのものは取らない（第 2 の読み手を持たない）。

衛星比較は項目の生データを共通の STAC ページ処理から読む。続きの URL は応答を基準に解決し、
`method`・`headers`・`body` と、元の要求へ反映する `merge` を使う。探索状態は `complete`（最後まで到達）、
`sufficient`（指定年の観測で格子が埋まった）、`interrupted`（障害で中断）を記録する。
AlphaEarth は同年の交差タイルを列挙し、元の格子に合う部分窓を読んで有効な 64 次元ベクトルを合成する。
光学・SAR・分類・埋め込みで共通観測、欠測、変化の面積は §1.4 と同じ緯度行ごとの球面積を積み上げ、
画素率と面積率を別に返す。

| 扉 | 何をするか |
|---|---|
| `catalogs()` / `add()` | 問い合わせるカタログの登録簿（STAC API・OGC API – Features）。**種別は述べる**（アドレスから推測しない）。`add()` は https の公開宛先だけ |
| `discover({q,bbox,time,…})` | 各カタログの `/collections` を読み、場所・期間を**覆うと述べている**コレクションを返す。`q` の語は全部が要る |
| `inspect(ref)` | コレクション自身の述べること、標本アイテムの資産（COG か・バンド・単位）、`evidence`、そして**読むための ref**（`refs.features`＝`ogc:…`、`refs.grids`＝`url:…`） |
| `items(ref,{bbox,time,maxCloud,limit})` | 1 コレクションのシーン（日時・雲量・解像度・EPSG・プラットフォーム・SAR の mode/偏波/軌道方向・**述べられた欠損率**）。1 ページだけで、`continues` が続きの有無を述べる |
| `scenes({bbox,time,modality,maxCloud,catalogs,perModality,limit})` | **種別（`optical` / `sar` / `dem` / `lidar`）で、全カタログ横断**に「この場所・この時期のシーン」を探す。種別は STAC の述べる欄（`sar:*` summaries・`eo:bands`・標高／LiDAR の語）から読み、ホスト名では決めない。各シーンに日時・雲量・欠損率・解像度・プラットフォーム・**コレクションのライセンス（原文）と規約リンク**・読むための `refs.grids`（`url:<COG>`）を付ける。**「無い」は 3 種を分けて返す**: `no-collection`（その種別を述べるコレクションが問い合わせ先に無い）／`no-scene`（コレクションは述べるが期間にシーンが無い・`atOtherTimes` に他の時期の在り処・雲量で落とした数）／`not-answered`（応答が無い＝「訊けなかった」）。**DEM は時系列でないので期間を適用しない**（`periodApplied:false`）。**非商用ライセンス（`-NC`）のコレクションは `excluded` に理由つきで挙げ、探さない**。`proprietary` は STAC が「規約はリンク先」を表す語で、開放とも閉鎖とも言わずリンクを示す。1 コレクション 1 ページ・種別ごとの問い合わせ数は `perModality`（既定 6・超えた分は `collectionsNotAsked`）。入力の `refs.grids` は `data.gis` の `url:` 入力に渡せる（変化解析・モデルが読む入口と同じ） |

### 完全性の 3 つの主張を混ぜない
1. 供給元が窓の全部を返した — 読む扉の `coverage`（`js/gis-sources.js` の `coverageOf()` の判定）。
2. 供給元の範囲が窓・期間を覆うと述べている — `evidence.spatialExtent` / `temporalExtent`（`covers` / `overlaps` / `unstated`）。
3. 世界の全部である — `evidence.worldCompleteness` は**常に `unproven`**。

### 守っていること
- **応答しなかったカタログは「無かった」ではない**（`discover()` はカタログごとに `answered` / `pages` / `complete`）。
- **ライセンスは述べられたまま、述べが無ければ null**（`open` と読まない）。
- **宛先**: https のみ・認証情報つきは断る・ループバック／私的／リンクローカルを名指す宛先は `url-not-public`（名前だけで判定し DNS は引かない）。
- **通信の開示**: `scripts/outbound-hosts.json` とプライバシー §4（en/jp）に検索先ホストを載せた。送るのは頼んだときだけ。

### Atlas
能力 `data.gisRemote`（`discover`・`search`・`inspect`・`items`・`acquire`・`status`・`catalogs`・`add`・`sources`）。`sources` は**このアプリ自身**の供給元が述べる取得能力を 1 回で全部返す
（`IntMapGisSources.capabilityTable()`。何も訊かない。述べていない＝`null` と「できない」＝`false` を数え分ける）。

### 発見・取得・検査・投入を状態で持つ — `js/gis-pipeline.js`
「見つかった」は 1 語で 5 つの事実を覆っていた（カタログが在ると述べた／取ってよい／バイトが来た／中身が本物／データセットになった）。
台帳は段ごとに `ok` / `partial` / `failed` / `blocked` / `unknown` / `pending` を持ち、**`analysis` は書けない**（段から導出: 全部 ok＝`ready`、partial を含む＝`ready-partial`＋欠けた所、それ以外＝`not-ready`＋止まった段）。
- **観測できなかった（unknown）と、観測して無かった（failed）と、取る立場にない（blocked）を分ける。** タイムアウト・到達不能・中継の予算切れ・5xx は再試行できる `unknown`。ログイン画面への転送・401/403・署名の取り方が述べられていない 409 は `blocked`（**迂回しない**。IntMap は誰の資格情報も預からない）。404 は `failed`。
- **中身を見る**（`inspectRaster` / `inspectFeatures`）: 空・全 nodata・一部 nodata・述べられた値域の外・窓の外・幾何が無い。空の答えは「この窓では空」であって「世界に無い」ではない。全 nodata の格子はレジストリには入りうるが、台帳は `dataset: failed`（分析してはならない）と言う。
- **日付変更線**: 窓を ±180 で割り、**各側をカタログが持つ、その側を自分の bbox が覆うアイテム**から読む（サーバは縁に触れるだけの隣のタイルも返す＝実測）。2 ファイルは 2 データセット（モザイクにしない）。片側が無ければ親は `ready-partial` で**どちらの側か**を言う。
- **応答しないカタログ**: `discover`/`search` は `kind_of_silence`（unresponsive・unreachable…）と所要 ms を返し、台帳がカタログごとの回数を数える。
- **先着採用**: `search` に `until:"ready"`＋`bounds`・`width`・`height` を渡すと、全カタログの応答を待たず、**窓を覆うと述べる候補を実際に読み（`acquire`）、値を検査して `ready` になった最初の 1 件**を `early` として返す。残りのカタログへの問い合わせは止めず、`follow` ハンドルで完了後の一覧（後から届いたものを含む）を取れる。判定は記録の文面でなく読んだ値（空・全 nodata は採らない）で、**どれを使うかは Atlas が決める**（早く届いたものは最良とは限らない）。
- Atlas: `data.gisRemote` の `acquire`（1 つの ref を全段に通して**状態**を返す）・`status`（このセッションが触れたものの状態）。**`ready` / `ready-partial` でないものを分析の入力にしない。**

取得の段と結果は試行 ID ごとに記録する。同じ URL で再試行すると別の記録になり、今回のウィンドウと登録した
データセットの版を追える。停止信号は検索・デコードまで渡し、登録の直前にも確かめる。
ページの途中で停止した取得は、受領済みのページと続きの要求をセッションに保持する。返った `resume.cursor`
を取得のカーソルとして渡したときに続け、完了済みページは再取得しない。
ファイルの矩形が窓を覆っていても、欠測が残る間は同じ観測日時と帯を持つ候補を調べる。十分な解像度で
対象部分を覆う完全な候補があれば、元の部分データを置き換えて返す。残る欠測は `coverage.incompleteObservations` に示す。

STAC の取得では、コレクションの条件に加えて、読むシーンと資産の期間・雲量・解像度を照合する。厳格指定では、条件を確認できないシーンを採用しない。範囲は [RFC 7946 §5](https://www.rfc-editor.org/rfc/rfc7946.html#section-5) の 4・6 要素を水平範囲として扱い、日付変更線をまたぐ窓は分けて読む。それぞれのタイルを個別のデータセットとして登録し、実際に読めた範囲の和集合を `coverage` に返す。重複部分は一度だけ数え、残った穴は `missingBounds` に記録する。各 `part` はシーン ID・観測日時・雲量・公称解像度・読取解像度・有効画素率を返す。幾何学的な被覆率と有効画素率は別に示す。

衛星の二時点比較では、検索・COG・出力格子で同じ日付変更線の扱いを使う。共通観測率と面積は指定範囲の同じ格子で計算し、前後の観測率・シーン全体の雲量とは別に返す。比較に必要な画素数を満たし、一部が欠測なら部分結果と観測マスクを返す。マスクの分類は両方欠測・前だけ観測・後だけ観測・両方観測の4つ。変化の帯は欠測を保持し、画面・地点照会・区域集計・GeoTIFF・プロジェクト保存で後から判別できる。年次土地被覆では、STAC の版開始日（なければ観測日）が指定年に属するタイルだけを合成する。連続値の増減と、差分の中央値および MAD に基づく外れ値は別の結果として扱う。

### メタデータ検索 — `js/gis-catalog-search.js`
`ref:"<catalog>/<collection>"` で資料を取得済み一覧または提供元の詳細へ直接照会できる。
`catalogs` と `kinds` は問い合わせ先を送信前に絞る。保持資料は `dataset:<id>` で引け、
`licensed:true` は来歴に記録されたライセンスも読む。検索結果と `status` は、コレクションの範囲とは
別に、STAC で最後に実施した地点・期間の観測照会を保持する。地点は STAC の `intersects` で渡す。
取得前のファイル確認は先頭 1,024 バイトまで読み、範囲を無視した応答をキャンセルする。空や途中で切れた範囲は読取失敗を返す。
`search` は `discover` に **解像度**（`maxGsd`/`minGsd`・m。STAC の `summaries.gsd`・`raster:bands`・`item_assets` から。名前や数字入りの題名からは読まない）・**雲量**（`eo:cloud_cover`）・**ライセンスの有無**・**種別**・**出所**（カタログ／このセッションが持つもの）を足し、語の置き場所で重みを付けて並べ、**ファセット件数**と**何が何件落ちたか**を返す。述べていない項目は既定で残して「不明」と注記し、`strict:true` で落とす。`items:true` は上位数件の**シーン**（日時・gsd・雲量・資産）を 1 回の STAC `/search` で添える。`items` は 1 コレクションのシーンを窓・期間で列挙する（1 ページ、`continues` は上流の `next` の有無）。

年月日を先発グレゴリオ暦の UTC で厳密に解釈する。西暦 0000〜0099 年をその年として扱い、
年月日だけの指定はその年・月・日の全体を含める。存在しない日と逆順の期間を拒む。発見時の期間条件は交差検索とし、
Atlas の地理計画ではその交差と公称範囲による全期間の被覆を区別する。データ要件の
`timeEvidence` に `inside`、`endpoints`、`each-year` を指定すると、STAC のシーン日時または保持データの
観測軸から期間内・両端・各年を検証する。観測が確認できていない窓と、全件を読み観測がなかった窓は別に返す。

### まだやっていないこと
世界規模のベクタを**メモリに載せず**分割して保存・検索する基盤（GeoParquet・DuckDB / PostGIS）、長時間・大容量解析の非同期ジョブ、
解析結果の永続キャッシュ、複数供給元の品質・優先順位の機械可読な統合。

## 5.12 Overture Maps を窓で読む — `js/gis-overture.js` (`window.IntMapGisOverture`)

世界の places（~9 千万）・buildings（~25 億）・addresses・divisions・transportation・base を GeoParquet で配る Overture Maps を、
**一括で取り込まず**、言われた窓のぶんだけ読む（実測と、DuckDB-WASM を採らなかった理由は
[`dev-notes/2026-11-20-overture-maps.md`](../dev-notes/2026-11-20-overture-maps.md)）。

```
release({version?})                 最新のリリース（STAC の `latest`。コードに版を書かない——バケットは 60 日で消す）
themes({version?})                  そのリリースが持つ theme / type（カタログから）
plan({theme,type,bbox})             窓に掛かる**ファイル**だけ（行は読まない）
query({theme,type,bbox,where,columns,limit,first})   窓の行を GeoJSON で。何を読んだか（row group・MB・秒）を添える
acquire(…)                          query を `window.IntMapData` のデータセットにする（次の手の入力）
worldNodes(result)                  world_graph_nodes（`ids.gers`）と識別子の履歴の行
```

- **読み方**: ①STAC のファイル範囲 ②Parquet フッターの row group 統計 ③`bbox` と条件の列だけ走査 ④当たった row group の残りの列。
  条件は `where:[{field,op,value}]`＝**`js/gis-ops.js` の `CONDITION_OPS` と同じ語彙**（`field` は列か `names.primary` のような道筋）。
  連絡先の列（websites・emails・socials・phones）は名指しされたときだけ読む。時刻を持つ列も `where` の条件列として先に絞る。
  `acquire` はリリース・地域・条件・列・件数が一致する保持済みのデータセットを再利用する。列指定時も出典と利用条件は保持する。
- **読み取り量**: Atlas のブラウザー経路では専用 Worker で Parquet を復号し、版付きの共有バイト範囲は合計 32 MiB を上限に保持する。
  `limit` で返す地物数を絞りながら総数を数えられる。先頭だけが必要なら `first:true` と `limit` を指定する。
  後続があると確認した時点で止め、未走査の範囲があれば `available:null` と `read.complete:false` を返す。
  読めた地物のまとまりは `onBatch` で受け取れる。停止時は残りの取得を中断する。
- **3 つの主張を混ぜない**: ①このリリースが窓について持つ行は読んだ（`coverage`＝`coverageOf`。`limit` で切れば `sample`）／
  ②行の箱が窓に掛かる（`windowTest:'bbox-intersects'`。点は厳密・面は上位集合）／③世界の全部（`worldCompleteness:'unproven'`・常に）。
- **ライセンスは行が述べる値の集合**（`sources[].license`）。1 行も述べていなければ**欄ごと無い**。統治の語彙
  （`js/data-governance.js`）で書かれた `provenance` を持つので、`read()`／`account()`／`freshness()`／`attribution()` がそのまま読む。
- **取るホストは Privacy §4 が名指すものだけ**（`host-not-disclosed`）。カタログの `href` はデータであって命令ではない。
- **GERS は振り直される**（Overture 公表で月 ~6.5%）。対象の同一性は、行が述べた元レコード（`sources[].record_id`）の一致でのみ
  決める（`world_graph_adopt_id`）——位置・名前では決めない。履歴は `world_graph_id_history`、古い id からは
  `world_graph_resolve_id`（[`docs/DATABASE.md`](DATABASE.md)）。
- **Atlas の扉**は `data.gisOverture`（`js/atlas-cap-data.js`）。**生の実測**は `node scripts/overture-probe.mjs`（ネットワークが要る・CI は走らせない）。
- changelog の `removed` を履歴へ書く経路と、建物の大きな窓の実測は未了。

## 6. どこまでやるか・何をやらないか（現時点）

- **⚠ #R759 まで、Worker には呼び出し元が 1 つも無かった。** `run` / `register` / `probe` を呼ぶコードは
  `js/` にも `tests/` にも**0 件**で、登録ジョブは 1 本、その 1 本も誰も走らせていなかった。
  ⇒ **いま `rasterDiff` の画素ループは別スレッドで走る**（`js/gis-ops.js` が口を渡し、
  `js/gis-raster.js` の `diff()` が使えるときだけ使う）。⚠ **算術の実装は 1 本**——ジョブ関数が
  画素ごとの規則を持ち、**主スレッドの腕も同じ関数を呼ぶ**（2 つの綴りは 2 つの答えになる）。
  結果は `transferable` で戻り、複製を作らない。⚠ **中止は走行中の算術に届く**（実測: 400 万画素の
  うち報告できたのは 1.6% で、閉じの進捗は来ない＝殺されている）。⚠ **使えなかったことは結果に
  書かれる**（`worker: {used:false, reason}` ／ op の `stats.worker`）——成功した実行の診断なので
  `why` ではない（`why` は拒否のコード）。
- **⚠⚠⚠ (#R783) カーネルの関数そのものを運ぶ扉ができた。** `provide(name, fn)` が `fn.toString()` を
  Blob の中で `LIBS["name"]` に組み、ジョブは `ctx.lib.<name>` で呼ぶ。⚠ **自由名にしない**のが要点
  ——自由名は `check-split-scope` が正しく落とし、Worker の中では intrinsic の遮蔽が観測できない。
  `register(…, {uses:[…]})` が参照先を宣言し、未提供なら**登録の時点で** `job-library-missing`
  （4096² の 1 画素目で TypeError にしない）。⚠ これは「規則をジョブの中に書き写す」道ではない
  ——**第二の実装を作らない**ための扉である。
- **実際に移した演算: `warp.geometry`。** 出力画素中心の逆アフィン写像と areal のフットプリント箱が
  別スレッドで走る。⚠ **実装は 1 本**（`invAt` / `boxOf`）で、主スレッドの腕も同じ関数を呼ぶ。
  ⚠ **標本抽出は移していない。** 規則の持ち主は `js/gis-raster.js` で、`window` を読み、
  `read(bandIndex)` は復号し得る——「nearest は索引参照だけ」と書けば void 規則・端クランプ・
  sentinel 判定が 2 か所になる。投影された格子も移せない（画素ごとに proj4 が要る）ので
  `crs-not-in-worker` を述べて**その場で完走する**（分割・非分割・扉却下の 3 つがバイト一致であることを
  検査が測る）。
- **⚠ 上限は件数ではなくメモリ予算である。** `BLOCK_BUDGET_BYTES` = 64 MiB
  （**観測**: 4096² の float64 が 1 面 128 MiB で、呼び出し側と二重に常駐する。**失効条件**:
  SharedArrayBuffer 化、またはタブの上限を測り直したとき。**正本**: この定数と `budgetBytes()`）。
  `planBlocks({units, bytesPerUnit, budgetBytes, inFlight})` が**在空中の全部**に対する天井として割り、
  4 並列は「4 倍の常駐」ではなく「1/4 のブロック」になる。⚠ **全単位は走る**——ブロック数が増えるだけで、
  打ち切りではない。1 単位が入らなければ `budget-too-small` と述べる（無言の超過にしない）。
  実測（37×29・nearest・1 行 592 B）: 予算 1 MiB → 1 ブロック／4,736 B → 4 ブロック・ピーク 4,736 B／
  592 B → 29 ブロック・ピーク 592 B。
- ⚠ **この実装中に見つけた欠陥**: `runBlocks` が `take` を await していなかったので、非同期の消費者を
  持つ呼び手では 29 ブロックが同時に在空し、**読者の中止が落ち、ピークが格子全体になっていた**
  （同期の呼び手からは見えない）。中止は走行中の算術に届くことを実測で確認した
  （2000×2000 を 1 ブロックにして progress の瞬間に abort → 完了画素は 400 万未満）。
- **⚠⚠⚠ (#R819) 運べなかったのは算術ではなく、その周りのクロージャだった。** ここは長らく
  「`combine` と `rasterCalc` は運べない」「幾何の runner（sweep line そのもの）はまだ載っていない」と
  書いていた。どちらも**受け口の話ではなく、運ばれる側の形の話**だった——`js/gis-expr.js` の
  compile 済み `fn` は AST と数値規則を**閉じ込めた**クロージャで、`js/gis-geometry.js` はどの扉も
  module scope（`PC`・`geodesy()`・`SAME_EPS`・60 の補助関数）を掴んでいた。`provide()` は関数を
  **自分のソース文字列から**組み直すので、借りた名前は向こうで未束縛になる（`job-not-self-contained`）。
  ⇒ **算術を書き直さず、1 つの自己完結した factory に包んだ**——`exprKernel()` と
  `geomKernel(deps, call)`。借りているもの（sweep line・`IntMapGeodesy`）は**外**に残して引数で入る。
  ⚠ **実装は 1 本のまま**: このスレッドはここで作ったカーネルを呼び、Worker は**同じバイト**から
  組み直したものを呼ぶ（「両方が同じだけ間違っていれば緑」が原理的に無い）。⚠ **意味の規則は 1 つも
  動かしていない**ので `expr-1` / `geom-2` は据え置き——**新しい能力は、変わった答えではない**。
- **運ぶ扉。** 式は `js/gis-expr.js` の `worker.install(w, {rule})` ＋ ジョブ **`expr.rows`**
  （行の配列でも、等長の面の組でも受ける＝計算列と画素の両方）。⚠ **数値規則は写さずに渡す**
  ——「この文字列は数か」は `js/gis-datasets.js` の判断なので、`numberRuleFactory()` を**factory のまま**
  渡す（組み上がった object を渡すと、自由名がこちらの呼び出しフレームに残る）。規則の無い扉は
  **ジョブが作られる前に** `expr-no-number-rule` で断る。幾何は `js/gis-worker.js` の **`geometry.op`**
  ——この file は幾何を 1 つも持たず、**運び口**だけである。演算は `provideGeometry(op, fn)` で置かれた
  ものを名前で引き、**語彙は登録そのもの**（`geometryReady(op)` に先に訊けば、**形を複製する前に**断る）。
- **実際に運んでいるもの: `rasterCalc` の式。** ⚠ **格子を組むのは今も `combine`** で、Worker が
  置き換えるのは中の算術だけ（「二つの格子は一つの格子か」「この画素は欠損か」は動かさない）。
  ⚠ **答えのどれだけが向こうのものかは測る**——画素は `combine` が歩く順に消費され、**1 画素ごとに
  元の対を照合**し、合わない画素は同じ式でここで計算して `stats.worker` がその件数を述べる
  （`used` と名乗るだけなら、全部こちらで計算し直した実装と区別がつかない）。
  ⚠ **欠損は `null` で運ぶ。** 最初の実装は Float64Array に NaN を詰めていて（transferable・半分の
  バイト数）、**算術では現れない誤りだった**: `js/gis-expr.js` は非有限を `toNumber` の中で欠損として
  読むので `a - b` は全画素一致する一方、`coalesce(a,b)` と `isnull(a)` は `v == null` を訊くので NaN は
  数である。型付き配列は「無い」を持てないので、面は値の配列である。
- **⚠ 運べない演算が在り、それは隠していない。** 実測: `polygon-clipping` の `union` は
  «`return operation.run("union", geom, moreGeoms)`» で、`operation` は**その module の自由名**である。
  Blob から組んだ古典 worker は bare specifier を `import` できず、指紋の付いた chunk を
  `importScripts` もできない（`js/geodesy.js` も同じ形）。⇒ **向こうのカーネルは deps 無しで建ち**、
  sweep line や測地を要る演算は**こちらと同じ拒否**（`clipper-unavailable` / `geodesy-unavailable`）を
  答える。⚠ **その一覧は手書きではない**——`worker.ops()` は **deps 無しで建てたカーネル自身**に
  どれを完走できるか訊く（演算を足せば、それを走らせるコードが分類する）。今日渡れるのは
  位置の上の算術（`pointInGeometry`・`validate`・`areal`）である。
- **⚠ 単一の巨大な図形の中止は `terminate` であって、譲りではない。** 20 万頂点の多角形に対する
  sweep line は**分割できない 1 回の呼び**で、その中に中断してよい点は無く、同期呼び出し中の worker は
  message を読めない。だから枠は 1 つのジョブを持ち、`abortTask` が**スレッドを終わらせる**。
  ⚠ **途中の結果は答えにならない**（`progress` は件数しか運ばず、結果を運ぶのは `done` だけ）。
  ⚠ §2.6 の譲りの**代わりではなく隣**である: あちらが足すのは応答性、こちらが足すのは**並列性**、
  そして**止められること**の答えは 2 つで違う——`status().stopReachesRunningWork` がそれを述べる
  （主スレッドの経路は、同じ呼びが戻るまで CPU を握るので、そこでは立たない）。
- **⚠ 途中まで書いた消費者は、そう述べる。** `runBlocks` が失敗・中止したときの `partial`
  （`units` / `blocks` / `of`）は「使ってよい半分」ではなく、**捨てるか作り直す量の測定**である
  ——`take` は呼び出し元が持つ場所へ書くので、そう言わない拒否は「何も起きなかった」と読まれる。
- **`buffer` は別の module worker で走る**（`src/gis-buffer-worker.js`・`src/gis-buffer-worker-client.js`）。
  上の Blob worker は sweep line と測地を持てないので、**bundler が出す module worker**に
  `polygon-clipping` を静的 import させ、`js/geodesy.js` を副作用 import して、`js/gis-geometry.js` の
  `geomKernel`（`worker.kernelFunction()`）を `call` 口から呼ぶ——**ページが呼ぶ `bufferKmR` と同じ関数**
  なので、答えが走ったスレッドに依存する余地がない。実測（node 22・`scripts/gis-scale-bench.mjs --worker`・
  点 5 km）: 10 万点 **34 s → 9.9 s**、主スレッドの占有（event loop active）**23.9 s → 4.9 s**、heap 約
  700 MB（出力そのものの大きさで、スレッドを足しても増えない）。残る主スレッドは面積の列と複製の受け取り。
  ⚠ **1 地物 1 仕事なので、塊は件数でなく推定出力位置数で切る**（`steps + 4×入力位置`・塊の上限は
  `planBlocks` の予算、塊が 1 つで済む量でも 1 レーンあたり 2 塊に割る）。予算を超える 1 地物は主スレッドで
  計算し、落とさない。⚠ **運べなかった塊があれば運んだ分を丸ごと捨て**、全地物をこちらで同じカーネルが
  計算する（`validate` と同じ形）。`stats.worker` は `used: N of M features` /
  `not-used: <理由>`（`worker-not-mounted` / `worker-unavailable` / `nothing-large-enough` …）。
  ⚠ 検査は `tests/gis-buffer-worker-checks.test.mjs`（実スレッドで 1 バイトも違わないこと・起動不能・
  下限未満・中止）と `tests/gis-buffer-worker.spec.js`（bundle された worker を実ブラウザで）。
  ⚠ 下限（`BUFFER_CARRY_FLOOR`・約 1,500 点）は観測値で、worker を使い回す（pool を残す）ようにすれば下がる。
- **100 万件の `buffer` は、結果を平らな塊で持つ**（gis-scale・`js/gis-packed.js`）。実測（node 24・
  `scripts/gis-scale-bench.mjs --worker`・点 5 km・既定のヒープ上限）: 100 万点を全部配列で持つ旧経路は
  **234 s・heap +7,006 MB**（12 GB の上限を足してやっと完走・主スレッド占有 243 s・最長停止 14 s）。
  推定出力位置数が `CHUNK_ABOVE_POSITIONS`（800 万・**6.5 M 位置＝10 万点は従来どおりの経路**）を超える
  と、結果を**入力の順のチャンク**（地物の殻＋幾何を `Float64Array` に平らにしたもの）で持ち、worker は
  圧縮して**転送**で返す。同じ実測で **93 s・heap のピーク 512 MB・RSS のピーク 1.7 GB・主スレッド占有
  27 s・最長停止 0.7 s**。⚠ **答えは同じ**（同じカーネルが同じ地物を計算する。違うのは出来た地物の置き場
  だけ）で、`tests/gis-scale-checks.test.mjs` が全配列経路と JSON で 1 バイトも違わないことを測る。
  ⚠ **worker が無くても全配列へは戻らない**（塊をこのスレッドで計算し、経過時間で譲る＝中止も効く）。
  ⚠ **チャンクのレコードは `features()` を持つが、`MATERIALIZE_MAX_POSITIONS`（1,600 万位置）を超えると
  `too-large-to-materialize` で拒む**（OOM の代わりに名前のある拒否）。`chunks()` が 1 塊ずつの配列を返す。
  ⚠ **チャンクを入力にできる op**: `filter` / `compute` / `timeWindow` / `sample` / `spatialJoin` / `nearestJoin`（左の行が互いに独立なので、
  群ごとに走らせて連結すれば全体の答えと同じ＝行ごとに一致を測る）。出力もチャンク。それ以外は、収まる間は
  退避から非同期で読み戻して走らせ、超えれば `input-too-large-for-op`。書き出しは
  `IntMapGisExport.writeAsync` で GeoJSON と CSV を Blob に 1 塊ずつ組む。
- **チャンクの地物を地図に描く**。通常の `map.drawDataset`・GIS 操作卓から、現在の表示範囲に重なるチャンクを
  非同期に開き、候補地物だけを既存の GeoJSON ソースへ送る。反経線をまたぐ窓では両側を照合し、地物は元の順序・ID・座標のまま。
  ソースとレイヤーの ID は固定し、移動後に内容を置き換える。色分けは全データの属性を使い、出典とデータセット版を保持する。
  表示範囲の変更、停止、取り消し、削除、版の無効化では、旧読取が遅れて戻っても結果を確定しない。
  全データを配列にする上限には達していても、表示範囲が既存の群予算（最大200万位置）内なら候補をすべて描画する。
  単一地物が表示予算を超える場合は、表示窓での切り出しと画素間隔に応じた簡略化を試み、座標予算に収まらない場合に部分描画を明示する。
  地物の外接範囲から候補を選び、地物オフセットで必要な座標を読む。描画専用の行 ID でパン後の追加・削除・形状更新を送る。
  観測にはデータセット版と表示窓の世代を載せ、反映を確認できた世代を区別する。
  全体の範囲はチャンクごとの範囲から求め、表示範囲に地物がないときの自動移動と
  オブジェクト一覧からの移動に使う。
- **チャンクの結果は OPFS / IndexedDB へ退避でき、連鎖は 1 塊ずつ読み戻す**（gis-scale-spill・`js/gis-packed.js`）。
  実測（node 24・`--worker --spill`・100 万点 → buffer → `spatialJoin`〈within・400 区域〉）: **退避なし・最適化前 2,861 s・
  最長停止 43.8 s・主スレッド占有 1,577 s → 205.6 s・最長停止 1.7 s・主スレッド占有 97 s**（buffer 単体 104 s を含む。
  buffer 584 塊のうち 435 塊・join の出力 33 塊のうち 25 塊が外へ出た）。⚠ 時間は他セッションが走る機械での値。
  · **退避するのは重いほう（位置＝parts と xy）だけ**。殻（プロパティ）・地物ごとの型バイト・`odd` は常駐のまま（行数に比例する
    部分）なので、`count` / `geometryType` / `fields` / `withGeometry` は座標を読み戻さずに測れる。
    `attributeRows(from, n)` は重なる塊の属性行を返す。編集可能な入力の属性編集・取り消しも、対象の属性を処理して座標は開かない。
    属性フィルターは一致しない塊の座標を開かず、一致した行の
    packed 座標部分を範囲コピーする。
    常駐の位置が `limits().residentBytes`（256 MiB＝`MATERIALIZE_MAX_POSITIONS` が配列にするのを拒む大きさ）を超えたら、
    **古い塊から**書き出して手放す。入力中は最新の塊を残し、保存プロジェクトを開く処理の完了時には最終の塊にも予算を適用する。
    大きい塊の座標ページは外接範囲の中心を空間順で配置する。
    地図は表示範囲に必要なページだけを開く。論理行番号・地物 ID は元データと同じで、`chunkAsync(i)` と
    `rec.chunksAsync()` は 1 塊ずつ元の順序で読む。`chunk(i)` / `rec.chunks()`（同期の戸）は退避した塊に `chunk-spilled` と
    名前で答える。
  · 置き場は書込可能な OPFS または IndexedDB。OPFS はストアごとにディレクトリと Web Lock を持つ。
    掃除はその所有権を取得できたディレクトリだけを消す。OPFS が書込みを拒んだ場合は、その書込みを IndexedDB で試す。
    利用できる退避先がなければ `chunk-spill-failed` と理由・予算・
    書込済み塊の数を返し、新しい塊の受入を停止する。buffer・packed フィルター・塊ごとの演算は、同じ実行コンテキストで
    `run(step, { resume })` に失敗応答のトークンを渡すと処理済みの位置から続く。パネルの「再開」と同じ保存プロジェクトの
    再読込みもこの経路を使う。入力の版が変わった場合は再開を拒む。完了時に結果を登録し、取消または
    `discardResume(token)` で中断分を解放する。読み戻せない塊は `chunk-lost` または `chunk-corrupt` と答える。
  · **答えは同じ**: 書いたバイトが読むバイト（`Float64Array` の往復は厳密）、順序も入力のとおり。`tests/gis-scale-spill-checks.test.mjs`
    が退避した buffer → join → 書き出しを全配列の連鎖と JSON で一致させる。
  · **連鎖の実行計画**: `buffer → spatialJoin` は 2 段とも**レシピとして登録される**（再生できる）まま、中間の結果は**メモリに
    全体を持たない**——位置は外へ、join は 1 塊ずつ（群ごと）読み戻して走る。⚠ 中間を登録せずに融合する案は採らなかった:
    `js/gis-project.js` が再生するのは `{op, inputs, params}` で、消えた中間を名指す段は再生できない（それを直すには保存形式の改訂が要り、
    本件の範囲を超える）。
- **`spatialJoin` / `relate` の速さ（`intersects` / `contains` / `within`・同じ答え）**。実測（100 万点の buffer の出力を 400 区域へ）:
  結合が 1 ペアあたり約 1.2〜4 ms で、**全ペアで polygon-clipping（difference / intersection）を走らせていた**ことが 48 分の
  大半だった（索引は既にあり、候補は 1 区域前後）。構造で直した: 述語の前に **「その図形の箱が区域のどの辺にも触れない」**
  （箱は連結なので平面の 1 つの面の中＝図形は丸ごと内か外で、位置 1 つが決める）か、**「辺から余白（1e-7°）以上離れた位置が 1 つ
  内／外にある」**（contains は外の位置が 1 つあれば偽、intersects は内の位置が 1 つあれば真）で決まるペアは掃引を呼ばない。
  ⚠ **証明が成り立つところだけ決め、他は従来どおり掃引に訊く**（辺が箱に届く・日付変更線や極の近く・半周以上の幅・位置でない
  座標・辺が 4,096 を超える区域の頂点判定）。決して境界とは答えず、許容も読まない。`globalThis.IntMapGisNoFace` で切り、同じ
  1 万超のペア（辺・角・穴の縁・切れ込み・余白の内外・日付変更線・極・世界を巡る環・位置でない座標）を両方で訊いて**判定も拒否も
  一致**することを測る（判定を反転しても、余白を 0 にしても落ちることを確かめた）。
- ⚠ **残る費用**: 区域の辺にかかる図形（数 % ）は従来の掃引（1 件 数 ms）。
- **`spatialJoin` の対は worker で走れる**（gis-worker-columnar）。対の述語は `GG.relateBlock`（`js/gis-geometry.js`）が**書かれている唯一の場所**で、ページも
  `src/gis-buffer-worker.js` も同じ関数を呼ぶ。候補（索引・右の行順）はページ側、対は worker。先頭 64 行を本スレッドで測り、残りが 1 s（thread 起動の観測値）を超える射影のときだけ使う。
  壊れた答え・死んだ thread は同じ kernel で本スレッドが計算し直し、取り消しは thread を終わらせる。`stats.worker` がどちらが走ったかを述べる。実測（25 万点 buffer → join）:
  join 39.9 s → 15.8 s・主スレッド占有 17.9 → 12.9 s・最長停止 1.27 → 0.82 s。⚠ **占有は 1/10 にならない**——残りは退避した塊の展開・再 pack・出力行の組み立て（未着手の次の一手は
  packed のまま worker へ渡すこと）。`dev-notes/2026-11-20-gis-worker-columnar.md`。
- **殻（プロパティ）は列で持つ**（`compactShells`・`js/gis-packed.js`）。100 万行の殻 160 MB → 8 MB（キーの和集合＋存在ビット＋キー順の変種。対応できない塊は行のまま）。
  `rec.attributeRows(from, count)` は結果が `features()` を拒む大きさでも、**表示する行だけ**（プロパティのみ・位置は読み戻さない）を返し、属性表がそれを描く。
- **大規模エンジンへ渡す戸**（`IntMapGisOps.registerEngine` / `opts.engine`）。組み立て時に
  同梱の `spatial-worker` を登録する。`spatialJoin` を指定して実行でき、述語はローカル側と同じ球面規則を用いる。
  Worker が答えたブロックとローカルで補ったブロックを数え、実際に Worker が答えたときに計算元を記録する。
  外部経路の既存の実測（100 万点 × 400 区域・within）: IntMap 17〜22 s／DuckDB-Wasm+Spatial 6.9 s
  （拡張の初回読込 11 s）／DuckDB native 1.1 s（`memory_limit=128MB` でも 1.4 s）。**同値性は測った**（`scripts/gis-engine-equivalence.mjs`・DuckDB Spatial 対 `relateBlock`・intersects / within / contains）: 内部の点・辺や頂点の上の点・辺を共有する面・穴・線・長い辺は**全ペア同じ行**で、
  違ったのは日付変更線（180 をまたぐ面・±180 上の座標）と極（緯度 90 の点）だけ。⇒ 平面の世界（経度 ±180・緯度 ±90 を含まず、辺が反経線をまたがない）に入る入力だけを `js/gis-engine-domain.js` の `planarEquivalent` が許し、
  外れたら既存 GIS に戻って理由を `stats.engineDeclined` に書く。**外部の DuckDB-Wasm と Spatial 拡張の配信は未実装**。無言にもしない: 選択は `stats.engine`・`provenance.computedBy` に記録され、辞退・例外は同じ step を既存 GIS へ戻して `stats.engineDeclined` に理由を残す。
- ⚠ **近傍依存（近傍検索・和集合の縫い直し）は未着手**で、分けたのは
  「出力画素ごとに独立な位置計算」と「1 呼びで完結する幾何演算」だけ。
  ⚠ **出力格子を丸ごと確保するのはやめた**（§1.4b-1 の受け皿）——`to4326` / `resample` の契約は
  そのままで、`opts.sink` を渡した呼びだけが窓で受け取る。
- ⚠ **`available()`（能力）と `probe()`（実測）は別の問い**: CSP が `blob:` を拒むことは throw では
  なく error イベントで出るので、同期では原理的に答えられない。
- **分割読み込みは格子にはあり、地物にはまだ無い。** GeoTIFF は **`{size, read(offset,length)}` と
  いう 1 つの契約**でバイトを取り、HTTP Range の供給元と全バイトの供給元が同じ画素を返す（§1.4a）。
  窓を覆う tile／strip だけを読み、overviews から**要求を満たす最も粗い段**を選べる。⚠ 一方
  `features()` は今も**保持している配列を返す**（扉が 1 つ、という意味であってストリーミングでは
  ない）。⇒ 地物の大きさは、いまも「メモリに載るか」で決まる。
- **格子の再標本化は 6 方式**（§1.4b）。nearest・bilinear・cubic が**点**を訊き、average・sum・mode は
  出力画素が**覆う範囲**を集約する。⚠ その違いは `kind:'point'|'areal'` として**宣言されて**おり、
  areal の方式は footprint を要求する（無ければ `sample-cell-not-stated` で断る）。⚠ `sum` は
  **総量を保つ**ので average とは別の実装である（人口を平均すると人が消える）。一覧は
  `IntMapGisRaster.sampleMethods()` が母集合。
- **解析用の座標系は選べる。ただし選ぶのは読者で、格納は動かない。** データセットの `crs` は
  **今も常に `EPSG:4326`**（下流の全部が lng/lat 度を前提にしているので、ここは動かさない）。動いた
  のは**測る面**のほう: `measure` op が `crs` を取り、`js/gis-crs.js` の `projection()` が作る面
  （UTM 60 帯・Web メルカトル・Mollweide・正距方位）の上で面積と長さを測る。⚠ **歪みが同じ行に
  載る**（`…ScaleMin` / `…ScaleMax`）——60°N の Web メルカトルの面積は真値の 4 倍で、註の無いその数は
  この記録が繰り返し捕まえている形そのものだから。⚠ **自動では選ばない**: `suggest()` は並べるだけで、
  `assess()` は「何度はみ出したか」を返す。
- **GeoTIFF は #R756 で BigTIFF・PlanarConfiguration 2・predictor 3 を読むようになった。**
  ⚠ **分岐を足したのではない**——BigTIFF は offset 幅・IFD の項目数・項目長が違うだけなので、
  その 4 つを読み取り器の引数にした（同じ 1 本の walk が両方の容器を読む）。predictor 3 は
  **バイト平面を分けてから差分を取る**ので、整数の predictor 2 の一般化ではなく別の算法である。
  **読まないものは今も名前を付けて断る**: JPEG-in-TIFF・**8 バイト以外の offset 幅を述べる BigTIFF**・
  登録名つきのその他の圧縮・8 の倍数でない bit 深度・**地理参照の無い TIFF**（§1.4a）。
  ⚠ JPEG-in-TIFF が残るのは手抜きではない: 量子化表とハフマン表がタグ 347 に分離され、
  プラットフォームの復号器は 8bit sRGB を返す——**この扉が運ぶ標本ではない**。⚠ 範囲取得に
  対応していないサーバも同じ——黙って全体を落とさず `range-unsupported` で断り、全体取得でよいと
  読者が述べたときだけそうする（そのときは答えが `wholeFile` と述べる）。
- **供給元の `completeness` が `all` になるのは、その行が自分でそう述べたときだけ**（§5.5・§5.6）。
  #R756 で `heritage` と `volcanoes` が述べるようになり、**取り込んだファイル以外で初めて `all` が
  到達可能**になった。⚠ **(#R763) それが「点けてから」でなくなった**——`load()` を述べる 3 行
  （`heritage`・`volcanoes`・`pharma`）は**一度も描かれていなくても**読める。残りの行が今も読めない
  のは宣言が足りないからではなく、**上流の実態がカメラ矩形や件数上限を持つから**である（#R759 の実測）。
### ⚠⚠⚠ (#R783) 「宣言を足せば取れる」ではない — 航空を実測した

`aircraft` は #R783 で**窓を指定した取得口**を持った（`acquire(req)` は `req.bbox` を使い、
**カメラを 1 度も読まない**）。本番の `aviation-feed` を 4 窓で叩いた実測:

| 窓 | 件数 | 箱の外 | 上流の被覆 |
|---|---|---|---|
| 日本 128,30,146,40 | 605 | **0** | `lattice 856/980` |
| 西欧 −10,40,10,55 | 2,661 | **0** | 同 |
| 米 −125,30,−70,50 | 6,111 | **0** | 同 |
| 世界 | 15,116 | **0** | 同 |

**取れるもの**: 窓（上流が本当に実行する。箱の外 0 件・日本と西欧の交わり 0 件）／安定 ID＝ICAO の
24bit hex（重複ゼロ）／機体ごとの観測時刻／答えの組立時刻／出典。
**取れないもの**: **全件性**（980 格子タイルのうち 856 しか一度も訊かれていない＝124 は未知の空）／
ページングと `cursor`／`where`・`fields`／過去の時点（now 専用）。

⇒ ⚠ **`complete` は定数ではなく上流の文である。** `readReach()` の戻りで、`lattice p/t` の `p<t` は
`false`、**`p===t` でも `null`**（一度訊いた空 ≠ いま保持する空）。結果 `completeness` は `partial` に
固定され、**`all` には到達できない**。`resolution` に `lattice 856/980` をそのまま載せて読者に見せる。
⚠ `where` / `cursor` / `fields` は**申告しない**＝名指しで拒否する（持っていない能力を宣言しない）。
⚠ **同じ窓を 2 回訊くと ID 集合は時間で変わる**（実測 604 → 611・削除 0）。カメラでは変わらない
——それが完了条件で、時刻で変わることは実データの性質であり `asOf` と `resolution` がそう述べる。

⚠ **束（layer-packs）の 3 分岐は表になった。** 束が自分で `id` / `row` / `label` / `source` / `holds` /
`get` を名乗り、汎用ループが回る——**新しい束は登録するだけで取得可能になる**（一覧を手書きしない）。
⚠ そして `acquireBundle()` は**必ず決着する**: 旧分岐は `if(!M||!M.features) return;` で callback を
呼ばず、`js/map-ui.js` の promise が**永久に pending** だった（拒否でもエラーでもなく、無言）。

⚠ 実測の副産物: `js/aviation-model.js` は worker からしか import されておらず、**メインスレッドに
`window.IntMapAviationModel` は存在しなかった**（worker の module graph は別物——#R341 が codec で
踏んだ罠の後半）。
⚠ 残りの行は今も `partial` で、それは欠陥ではなく**アプリの真の状態**である
  ——カメラ矩形で取る行（`aircraft`・`ships`）は `viewBound:true` と述べ、何も述べていない行は
  `extent-undeclared` のままにする（「知らない」を「全部だ」の代わりにしない）。
- **`js/gis-geopackage.js` は #R783 で書き手を持った。** ベクタ 1 レイヤーを書き出す（`write`）。
  ⚠ tiles も曲線幾何も今も扱わない（どれも名前を付けて断る）。WAL の残ったファイルも、サイドカーが
  手元に無いので断る。⚠ **b-tree は平衡させずに構築する**——行は rowid 昇順で一度だけ書かれ、挿入経路が
  存在しないので葉を前から詰めて interior を下から積むだけでよい。⚠ **標準が含意する auto-index 4 本を
  実際に建てる**（宣言だけして索引を建てないファイルは `integrity_check` が落ちる壊れた DB である）。
- **出口は #R756 でできた**（`js/gis-export.js`）。ベクタは GeoJSON・CSV・**XLSX（`js/office-writer.js`・列と幾何の規則は CSV と同じで型付きセル）**・GeoPackage・**KML 2.2・GPX 1.1**、
  ラスタは GeoTIFF・COG。⚠ **KML / GPX は WGS 84 だけを述べる**ので他の座標系は断る。**名前は
  `name` → `title` → `label` の最初の非空の値**で、無ければ名前を付けない（行番号や id を代入しない）。
  **時刻はデータセットが宣言したときだけ**（`instant` → `TimeStamp` / `time`、`interval` → KML の `TimeSpan`、
  `track` → `gx:Track` / 各 `trkpt` の `time`・`ele`）で、XML Schema の日時として書けない値は属性のまま残して数える。
  ⚠ **GPX に面は無い**ので、Polygon / MultiPolygon を含むデータセットは**型と件数を挙げて断る**
  （`export-geometry-not-representable`。黙って落とさない）。属性は KML では `ExtendedData`、GPX では標準要素と
  `<extensions>`（専用の名前空間）。XML 1.0 に書けない文字は取り除いて**数を述べる**。読み直しは `geo-import.js` の
  KML / GPX。ラスタの GeoTIFF は無圧縮。⚠ **「書き出せた」は「読み直せた」ではない**ので、3 形式とも既存の読み手
  （`js/geo-import.js`・`js/gis-geotiff.js`）が読み返し、**許容幅 0** で一致を測る。
  ⚠ **画素が一致しても場所が違えば別のデータ**なので grid の west/north/pixel も測る。
  ⚠ **持っていない出典を主張しない**——述べていないデータセットには欄自体を作らない。
  ⚠ CSV は**形式に出典の欄が無い**ので運ばず、運べなかったことを画面が述べる。
  ⚠⚠⚠ **#R783 まで、この節の「読み返した」は自前の読み手だけだった。** 同じ前提を共有した 2 つは
  互いを反証できない（[[intmap-co-designed-reader-cannot-falsify]]）。⇒ **第三者の実装に訊く**
  ——`python -m pip install rasterio pyogrio rio-cogeo` で **GDAL 3.12.4** が wheel ごと入り、以後
  ネットワークは要らない（`gdalinfo` はこのマシンに無い）。`sqlite3` は python の標準ライブラリなので、
  **素の python だけのマシンでも b-tree・索引・overflow 鎖の健全性は第三者が検証する**。
  ⚠ **読み手が無い環境では `skip` にしない**——`UNVERIFIED` を理由つきで印字し、
  `INTMAP_REQUIRE_THIRD_PARTY=1` では赤にする（「確認できなかった」を「成功」と同じ答えにしない）。
  ⚠ **第三者は必要な証人だが十分な証人ではない**: 初版の COG は IFD 0 に nodata の tag を 2 回
  書いていて、**GDAL も `cog_validate` も両方それを受理した**（先頭一致を取る）。捕まえたのは
  独立に書いた IFD walker で、修正は呼び手ではなく `assembleTiff` 自身に「1 IFD に 1 tag」を拒ませた。
- **#R783 で足した出力: COG とベクタ GeoPackage。** COG は 512×512 タイル・内部 overview・
  IFD が全部画素より前・overview 画素が先。⚠ **「圧縮した GeoTIFF」を COG と名乗らない**ので、
  名乗れる根拠は自分の表ではなく外の判定（`rio_cogeo.cog_validate` が `(True,[],[])`・GDAL の
  `LAYOUT=COG`）と、**同じ writer の strip GeoTIFF を同じ検査器が落とすこと**（参照が反対を
  言えることの測定）。⚠ ghost area は **BLOCK_LEADER / BLOCK_TRAILER を実装したうえで**宣言する。
  ⚠ **GeoParquet は入れていない**——thrift のメタデータ・符号化・圧縮を 1 から書くのは上の 2 つと
  同規模で、部分実装を「対応した」と名乗らない（`AGENTS.md` §3 の 3）。
- **中止は #R756 でラスタの画素ループの内側まで届いた。** それまで `js/gis-warp.js` の行ごとの
  `ctx.tick` は **#R749 以来 1 度も評価されていなかった**（`ctx:` を渡す呼び出しが `js/` に 0 件）。
  ⚠ **同期版と中断版の 2 実装は作っていない**——同じ 1 本のループが、`ctx` の有無で
  **いつスレッドを手放すかだけ**を変える。⚠ 刻みは**時間**（1 フレーム）であって件数ではない。

## 5.12 分析を再実行できる手順にする・外部の予測データを戻す — `js/gis-analysis-pipeline.js` ・ `js/gis-forecast.js`

**パイプライン（`window.IntMapGisPipeline`）。** Atlas が 1 段ずつ作った分析は、保存して 1 つの段の
パラメータを変えて再計算できた（`IntMapGisProject.setParams`）。「対象地域を変える」はできなかった——
窓は 1 つの段の引数ではなく複数の段が共有する値で、どの段がそれを使ったかが記録に無かった。
パイプラインはその記録で、段は `gis` の扉が取る action そのもの。2 つの印が手順にする。
`"$region"`（現在の地域 `[w,s,e,n]`）と `"$step:<id>"`（先の段が作ったデータセット）。**依存は印から導く**
——別の一覧は書かない。段の鍵は解決済みの手順、実際の入力 ID と版、演算実装版から作る。地域や入力版を変えると
影響を受ける段のみ再実行する。ライブ取得は `refresh` / `force` で取り直す。
⚠ 失敗した段の下流は `skipped`（`upstream-failed`）で、レジストリ上 `stale` になり、後続の演算は旧い答えを入力にしない。
`capture(datasetId)` は系譜と最初の取得要求から作る。属性条件、列、時点、範囲を持ち、日付変更線をまたぐ範囲も記録する。
新規実行は先頭から取得する。供給元の観測時点とページ継続位置は取得条件から独立している。
取得手順を復元できない取り込みや Python 記録は `not-capturable` で名指しに拒否する
（固定入力として凍らせると、地域が動いても黙って無視される）。定義は `IntMapGisProject.save(name, {extras})` で
データセットと同じ記録に入り、`load` が `extras` を返し、`restore` が戻す。Atlas の入口は `data.gisProject` の
`capture / pipelines / plan / region / runPipeline`（能力は増やしていない）。

**予測データ（`window.IntMapGisForecast`）。** `research.scenario` の `forecast` 引数。実在する 2 つの公開 API だけ
（2026-11-20 に応答を実測）: `open-meteo-flood`（GloFAS の河川流量・提供元のアンサンブルの最小〜最大と 25〜75 パーセンタイル）、
`open-meteo-forecast`（数値予報。幅は述べられないので出さない）。規約（open-meteo.com/en/terms を 2026-11-20 に確認）:
データは CC BY 4.0、**無料 API は非商用のみ**（1 日 10,000 回未満）、商用は有償プラン。記録（`terms`）にそのまま持つ。
**4 つを別々に持つ**: ① 観測 — この 2 つの提供元は測定値を配信しないので取得せず、渡された場合は**参照のみ**
（なければ `none-supplied`） ② モデル推計 — データセット `[model estimate]`、各地物に `dataClass` ③ 利用者の条件 —
そのまま保存し、`threshold` は**比較（`exceeds`）にだけ**使う（モデルへ戻さない） ④ 不確実性 — 提供元が述べた幅だけを
別データセット `[uncertainty]` に。地図は `dataClass` で着色する。取得に失敗した点・値の無い点（川の無いセル）は 0 でなく欠測で、
`failed` / `noValue` に数える。人口分布の予測は公開 API を確かめていないので**提供しない**。
