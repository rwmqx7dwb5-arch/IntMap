# IntMap — 企業アトラス (Company atlas)

> **この文書が正本**: 企業プロフィールと世界の拠点（facility）の**データモデル・出典規約・
> 生成パイプライン・カバレッジ判定**。UI の置き場所は `Architecture.md` §8、ファイル台帳は
> [`FILES.md`](FILES.md)、レイヤーの描画は [`MAP-LAYERS.md`](MAP-LAYERS.md)。
>
> ⚠ **ライブ株価・時価総額（Yahoo）と curated な 190 行の表は `js/companies.js` が正本**であって、
> ここではない。この文書が足すのは**その上に載る恒久的なプロフィールと拠点**。
> 株価がどの経路で運ばれるか（Edge Function `quotes-relay`。第三者の公開リレーは使わない）は
> `Architecture.md` §6.2 と §8.1.1。

---

## 1. 何のためにあるか

企業をクリックしたら、**その企業そのもの**と、**世界のどこで実際に活動しているか**が
1 枚で分かること。推測でそれらしい数値を埋めることではない。

したがって全体を貫く規則は 1 つ:

> **公表されていない事実は、欠損として扱う。埋めない。**

架空の工場・推測の CEO・出所不明の座標・年度を書かない財務値は、**この文書の違反**であり
`npm run check:companies` が落とす（§7）。

---

## 2. 母集合 — どの企業を載せるか

`data/companies/manifest.json`（`scripts/companies/discover.mjs` が生成）が**識別子の一覧**。
事実は 1 つも入っていない——「この行はWikidata のこの項目のことだ」しか書かない。

2 つの母集団を混ぜずに持つ:

| 出自 | 何か | 何件 |
|---|---|---|
| `curated` | **`js/companies.js` の `RAW` 表を parse したもの**（写しではない） | 190 |
| `discovered` | Wikidata が「大きい」と報告する企業を、**地域と業種の割当**で選んだもの | 350 |

⚠ **`curated` を写経しない。** `scripts/companies/manifest.mjs` の `curatedRows()` が
`js/companies.js` を実際に読む。2 つの表が食い違いようがないのはそのため
（食い違いは `npm run check:companies` の ① が落とす）。

**割当 (quota)** は `discover.mjs` の `REGION` / `REGION_QUOTA` / `PER_SECTOR_IN_REGION`。
指示書 §8 が挙げる地域と業種を跨がせるために存在する——無いと母集合は米国のテック企業になる。

⚠ **順位付けは `(国 × 報告通貨)` の中でだけ行う。** 為替レートを持ち込んで 2 社を比べない
（為替を使えば、出典に無い数字が選抜の根拠になる）。1 つの世界共通の売上下限は
**豊かな国のフィルタ**なので、割当に届かない地域には**国ごとの低い下限で 2 回目**を回す
（`poolForCountries`）。⚠ 40 か国を 1 つの `VALUES` に入れると WDQS は毎回 502 を返す——**1 国 1 クエリ**。

---

## 3. データの置き場所

| ファイル | 何 | いつ読むか |
|---|---|---|
| `data/companies/manifest.json` | 識別子の一覧（**ビルド時だけ**） | 実行時には読まない |
| `data/companies/index.json` | **軽い索引** — 1社1行、一覧・検索・地図の HQ 点に必要な最小限 | Companies を初めて開いたとき **1 回**（遅延） |
| `data/companies/profiles/<id>.json` | **1社ぶんの全プロフィール＋全拠点** | **その企業を選んだときだけ**（遅延・メモリキャッシュ） |
| `data/companies/footprint.json` | **全企業の全拠点の索引**（プロフィールから導出・§5.4） | **「企業の拠点の地図」を開いたときだけ**（遅延・約 270 KB／gzip 約 92 KB） |

⚠ **起動時に読むものは 1 つも無い。** `js/company-data.js` は `js/lazy-modules.js` 経由の遅延
モジュールで、`src/main.js` は import しない（`Architecture.md` §3 の遅延の 4 つの門）。
企業を 1 社読むには索引 1 枚とプロフィール 1 枚しか要らないので、**その読み方では 500 社ぶんの拠点をブラウザへ配らない。**
全企業の拠点を配るのは、読者が「企業の拠点の地図」（土地から読む）を開いたときの `footprint.json` 1 枚だけ（§5.4）。

`data/companies/profiles/` は `scripts/asset-report.mjs` の **prefix** 分類に載る
（`js/company-data.js` が `'data/companies/profiles/' + id + '.json'` と綴る）。

---

## 4. スキーマ

### 4.1 索引 `data/companies/index.json`

```jsonc
{
  "schema": 1,
  "generatedAt": "2026-08-23",
  "companies": [
    {
      "id":  "apple",            // 安定 slug。プロフィールの URL であり、保存されたビューが指す名前
      "n":   "Apple",            // 一般的な企業名（英）
      "ln":  "Apple Inc.",       // 正式名（あれば）
      "loc": { "ja": "アップル", "zh-hant": "蘋果公司" },   // 現地語名（あるものだけ）
      "cc":  "USA",              // ISO-3166-1 alpha-3
      "sec": "tech",             // js/tables.js の CO_SECTORS のキー
      "tk":  "AAPL",             // curated 由来のみ。無ければ ""
      "dom": "apple.com",
      "hq":  [-122.009, 37.3348],// 本社 [lon, lat]。無ければ null
      "hqc": "Cupertino",        // 本社の都市名（英）
      "lg":  "https://commons.wikimedia.org/…",  // ロゴ（§4.3）。無ければ ""
      "fac": 42,                 // この企業のプロフィールが持つ拠点の数
      "ctry": 17,                // 拠点が存在する国の数
      "cov": "full",             // §6 のカバレッジ段位
      "wd":  "Q312"
    }
  ]
}
```

### 4.2 プロフィール `data/companies/profiles/<id>.json`

```jsonc
{
  "schema": 1,
  "id": "apple",
  "generatedAt": "2026-08-23",

  "identity": {
    "name": "Apple", "legalName": "Apple Inc.",
    "local": { "ja": "アップル", … },
    "country": "USA", "sector": "tech",
    "industry": ["consumer electronics", "software"],   // Wikidata P452 のラベル（分類はしない）
    "founded": "1976-04-01",        // 精度どおり。"1976" / "1976-04" もある
    "website": "https://www.apple.com/",
    "logo": "https://commons.wikimedia.org/…",           // P154（§4.3）。無ければ空
    "legalForm": "corporation",
    "listed": true,
    "exchanges": [ { "name": "Nasdaq", "ticker": "AAPL" } ],
    "isin": "US0378331005", "lei": "HWUPKR0MPOU8FGXBT394",
    "wikidata": "Q312"
  },

  "leadership": [ { "role": "CEO", "name": "Tim Cook", "since": "2011-08-24" } ],

  // ⚠ 数値は必ず「値・通貨・年度／基準日・出典」の 4 点セット。どれか 1 つでも
  //    欠けたら、その項目ごと出さない（§7 の検査 ⑨⑩）。
  "scale": {
    "employees":       { "value": 164000, "asOf": "2024", "src": 0 },
    "revenue":         { "value": 391035000000, "currency": "USD", "fiscalYear": "FY2024", "src": 1 },
    "operatingIncome": { "value": 123216000000, "currency": "USD", "fiscalYear": "FY2024", "src": 1 },
    "netIncome":       { "value":  93736000000, "currency": "USD", "fiscalYear": "FY2024", "src": 1 },
    "totalAssets":     { "value": 364980000000, "currency": "USD", "fiscalYear": "FY2024", "src": 1 },
    "marketCap":       { "value": 3400000000000, "currency": "USD", "asOf": "2026-07-20", "src": 2 }
  },

  "business": {
    "products": ["iPhone", "Mac"], "services": ["iCloud"], "brands": ["Beats"],
    "segments": []
  },

  "org": {
    "parent":      { "name": "…", "id": "…", "wikidata": "Q…" },   // 無ければ null
    "subsidiaries":[ { "name": "Beats Electronics", "country": "USA", "id": null, "wikidata": "Q…" } ],
    "affiliates":  []
  },

  // 「販売されている」ではなく「法人・拠点が実在する」国だけ。
  "presence": [ { "cc": "JPN", "facilities": 3, "kinds": ["office", "rnd"] } ],

  "facilities": [
    {
      "id": "apple-park",
      "name": "Apple Park",
      "type": "headquarters",           // §5 の語彙
      "group": "hq",                    // 地図の色分け 6 種
      "cc": "USA", "region": "California", "city": "Cupertino",
      "address": "One Apple Park Way",  // 公表されているときだけ
      "lon": -122.009, "lat": 37.3348,
      "precision": "exact",             // exact | city | region  ⚠ §5.2
      "opened": "2017", "closed": null,
      "status": "operating",            // operating | closed | announced | under_construction
      "role": "corporate headquarters",
      "products": [], "research": [],
      "employees": null,
      "src": 0
    }
  ],

  "sources": [
    { "name": "Wikidata", "url": "https://www.wikidata.org/wiki/Q312", "retrievedAt": "2026-08-23" },
    { "name": "SEC EDGAR company facts", "url": "https://data.sec.gov/…", "retrievedAt": "2026-08-23" }
  ]
}
```

⚠ `src` は `sources[]` の**添字**。文字列 URL を各項目に書き写さない
（500 社ぶん重複すると索引より大きくなり、片方だけ古くなる）。

### 4.3 ロゴ — **ビルド時に解決し、索引とプロフィールの両方が同じ 1 本を読む**

ロゴも他の事実と同じ扱いで、**上流に訊くのはビルド時だけ**。`scripts/companies/build.mjs` が
Wikidata の **P154（logo image）** を取り、Wikimedia Commons のファイルパス
（`https://commons.wikimedia.org/wiki/Special:FilePath/<file>`）にして書く。

- プロフィールの `identity.logo` と索引の `lg` は、**このファイルの同じ 1 行から出る**——
  索引は `profile.identity.logo` **そのもの**を写すので、同じ URL を 2 回組み立てることはない。
- 現在の充足は **533 社中 435 社**（P154 を持たない企業は空）。
- 索引に載せてあるのは、**一覧が企業を開かずにロゴを描けるようにする**ため。プロフィールは
  その企業を選んだときにしか取らないので、索引しか持っていない一覧からは見えなかった。

表示側の段（Commons → Google favicon → モノグラム）と、そこで**何が外部へ送られるか**は
`Architecture.md` §8.1.1。⚠ **ロゴのホストを実行時に推測しない**——企業のドメインから
ロゴ URL を組み立てる第三者 API は、この経路には 1 つも無い。理由は
[`../DECISIONS.md`](../DECISIONS.md)。

---

## 5. 拠点 (facility)

### 5.1 種別の語彙

`type` は**後から足せる**。地図の色は `group` の 6 種だけを見るので、種別を増やしても
凡例は増えない（指示書 §6「色・アイコンを増やしすぎない」）。

| `group` | `type` |
|---|---|
| `hq` | `headquarters` `secondary_headquarters` `regional_headquarters` |
| `office` | `office` `branch` `subsidiary_office` `sales_office` |
| `factory` | `factory` `assembly_plant` `refinery` `smelter` `shipyard` `brewery` `mine` `power_plant` |
| `rnd` | `research` `rnd_center` `tech_center` `laboratory` `test_facility` `design_center` |
| `logistics` | `logistics` `distribution_center` `warehouse` `data_center` `port_terminal` |
| `other` | `store` `museum` `training_center` `other` |

⚠ **`store` は `other`。** 店舗網は §8 の別経路で、拠点と同じ扱いにしない。

### 5.2 位置の精度は必ず言う

`precision` は 3 値:

- `exact` — その施設そのものの座標が出典にある
- `city` — 出典は市までしか言っていない。**座標は市の代表点**
- `region` — 州・県までしか分からない

⚠ **`city` / `region` を `exact` として出さない。** 「工場」と称して適当な座標を置くことは
指示書 §4 が名指しで禁じている。UI は `exact` 以外に**必ず注記を出す**
（`js/company-panel.js` の `precisionNote`）。

### 5.3 どこから来るか

Wikidata の**一段の**所有・運用関係（`P127` 所有者 / `P137` 運用者 / `P749` 親組織 /
`P1830` 所有物）と、**直下の子会社 1 段**だけ。

**終わった関係は関係ではない。** Wikidata は売却・撤退した所有者・運用者・親組織を、終了時点（`P582`）付きの
通常ランクの文として残す。施設と企業を結ぶ文が**すべて**終了していれば、その施設はその企業の拠点として出さない
（子会社経由で届いた施設は、施設が述べる所有者・運用者がすべて終了しているとき）。判定は
`scripts/companies/wd.mjs` の `tieEnded`——SPARQL の文単位の形は WDQS で時間切れになったので、ビルドが
もともと取得する施設エンティティ（修飾子付き）で判定する。

**所在国は今日の地図の国。** `P17` は施設がかつて属した国も同じランクで並べる（例: ソ連・ロシア帝国・ウクライナ）。
述べられた国コードが今日の地図（Natural Earth admin-0）に無いときは、座標が入っている国に置き換える
（`build.mjs` の facilities の直後・`geo.mjs` の `countryIndex().isos`）。

⚠ **推移閉包 (`P749*`) を使ってはならない。** Toyota で実測: `?mid (wdt:P749|wdt:P127)* ?root`
は JR 東海に到達し、**東海道本線の駅が全部** Toyota の「拠点」になった（300 行の上限まで駅）。
一段＋型ゲートなら 22 件で、うち実際の拠点は 6 件。

**型ゲート**は `scripts/companies/facility-types.mjs` の許可リスト（`P279*` の閉包を
ビルド時に 1 回展開してキャッシュ）。許可されない `P31` の項目は拠点として採らない——
これが博物館・鉄道駅・都市そのものを弾く。

### 5.4 全企業の拠点 — `data/companies/footprint.json`（土地から読む）

プロフィールは 1 社ずつなので、「**この土地にどの企業がいるか**」には 533 ファイル（3.8 MB）を読まないと答えられない。
`footprint.json` はその答えの索引で、**プロフィールが公表している拠点を 1 行 1 拠点で並べただけ**——足さない・推測しない。

- 書くのは `scripts/companies/footprint.mjs` の `buildFootprint()` だけ。`scripts/companies/build.mjs` が索引を書いた直後に
  呼ぶので、毎週の再取得（§11.0）でも 2 つは同時に書き換わる。
- 形: `{schema, generatedAt（索引の日付）, companies:[id…], types:[種別…], statuses:[…], f:[[企業#, 種別#, lon, lat, cc, 精度#, 状態#, 名前]…]}`。
  座標はプロフィールの値を小数 5 桁（約 1 m）に丸めたもの。精度（§5.2）と状態は落とさない——地図のカードは市・地域の代表点を
  拠点そのものとして示さない。
- 読み手は `js/company-footprint.js`（`docs/architecture/08-ui.md` §8.1.1）。グループは種別から `js/company-data.js` の `groupOf` が
  導く（ここには書かない）。
- 門は §7 の ㉒（出荷したファイルが、いまのプロフィールから導いたものとバイト単位で同じか）。

企業索引を読み込めた時点で拠点表を要求する。同時の地図表示と集計は取得中の表を共有する。

### 5.5 企業でつながる国 — 本社の国と拠点の国の組

拠点の地図（§5.4）は「この土地に誰がいるか」に答える。答えられなかったのは**国と国の問い**——メキシコの工場は**どこの国の企業**のものか、
日本の企業は**どの国に**拠点を持つか。必要な事実は 2 つともすでにある: 索引の `cc`（**企業の国**＝本社の国）と、`footprint.json` の各行の
`cc`（**拠点の国**＝所在国）。`js/company-ties.js` はこの 2 つを組にして数えるだけで、**新しいデータも上流も足さない**。

- **向きは 2 つ**: `in`＝ある国にある拠点を本社の国ごとに（その国の拠点のうち外国企業のものの割合）、`out`＝ある国に本社を置く企業の拠点を
  所在国ごとに（海外にある割合）。国を選ばなければ世界の全組（`home ≠ cc` の拠点を組ごとに）。割合は拠点数の比で小数 1 桁。
- **所在国の無い拠点は組にならない**（`cc` が空の行。数えず、推測もしない）。国内の拠点（`home = cc`）は組ではない。
- **Atlas は `top` で上位 N 件だけを受け取れる**（相手国・組の順位の先頭 N。`query()` → `shown()` が `listed: { shown, of }` で総数を述べる）。
  件数と割合は切る前の読み全体のままで、答えは「全 M 件のうち上位 N 件」と言う。`top` を省けば全件。
- 線の端点は Natural Earth の label point（`countryStats[cc].latlng`）。持たない国の組は一覧には出し、**描いていないことを数えて述べる**。
- 2026-10-02 のプロフィールで実測: 拠点 4,399 か所（所在国のあるもの）のうち 1,898 か所（43.1%）が他国に本社を置く企業のもの、組は 521。
  メキシコの拠点 87 か所のうち 22 か所（25.3%）が外国 15 社のもの（米国 8 社・スペイン 4 社…）、日本の 54 社の拠点 363 か所のうち 131 か所
  （36.1%）が他の国（米国 18 社・英国 13 社…）。
- ⚠ **これは投資統計ではない。** 載せている企業（§2）について出典が公表している拠点だけで、線の無い組に取引が無いとは言えない。
  カードと Atlas の答えは毎回そう述べる（§1）。
- 門は `tests/wave4-companies-checks.test.mjs`（同梱の 2 ファイルを独立に数えた越境拠点数と、全組の和・全国の `in`／`out` の和が一致すること）。

---

## 6. カバレッジ段位 (`cov`)

指示書 §9 の「full coverage」を機械的に判定する。`scripts/companies-audit.mjs` が数える。

| 段位 | 条件 |
|---|---|
| `full` | 下の 8 つが**すべて**ある: 基本プロフィール / 本社 / 公式サイト / 業種 / 設立 / 代表者 / 従業員 / 主要財務（売上または純利益）/ **かつ** `facilities` に `hq` 以外の group が 2 種以上 |
| `core` | 基本プロフィール・本社・公式サイト・業種があり、拠点が本社を含めて 2 件以上 |
| `basic` | 基本プロフィールと本社がある |
| `stub` | それ未満（索引には出るがプロフィールは薄い） |

⚠ **段位は「埋まっている率」ではなく「何が公表されているか」の観測結果。**
非上場企業が財務を公表しないのは欠損であって不備ではない——だから `cov` を上げるために
値を作ってはならない。

---

## 7. 検査 — `npm run check:companies`

`scripts/companies-audit.mjs`。`npm test` に内包。落とす条件:

| # | 検査 |
|---|---|
| ① | `js/companies.js` の `RAW` の ticker が**全部**索引にある（curated を落としていない） |
| ② | company id の重複 |
| ③ | facility id の重複（企業内） |
| ④ | ticker の重複 |
| ⑤ | ISO-3 が実在しない国コード |
| ⑥ | 緯度が [-90, 90] の外／経度が [-180, 180] の外 |
| ⑦ | 座標が `0,0`（「値が無い」を「大西洋のギニア湾」と書いたもの） |
| ⑧ | 企業名・施設名が空 |
| ⑨ | 不正な URL（`website` / `sources[].url`） |
| ⑩ | 出典を持たない施設 |
| ⑪ | 通貨を持たない財務値 |
| ⑫ | 年度／基準日を持たない財務値 |
| ⑬ | 本社が無い企業（`cov` が `stub` より上なのに `hq` group の施設が 0） |
| ⑭ | プロフィールに属さない施設（orphan） |
| ⑮ | 同一企業内で座標が完全一致する別施設（重複投入） |
| ⑯ | `closed` があるのに `status` が `operating` |
| ⑰ | 索引の `fac` / `ctry` / `cov` がプロフィールの実体と一致するか |
| ⑱ | `precision` が語彙の 3 値のいずれか |
| ⑲ | 索引に載っているのにプロフィールのファイルが無い（およびその逆） |
| ⑳ | 主要企業（§9 の代表 19 社）の coverage 不足 |
| ㉑ | プロフィールが組み立てた日（`generatedAt`）を持たない・未来の日付・それより後に取得した出典を持つ |
| ㉒ | `footprint.json` が、いまのプロフィールから導いたもの（§5.4）と一致しない |

`--report` で企業ごとの coverage 表（指示書 §14 の形）を出す。

---

## 8. 大量店舗を持つ企業

Walmart / McDonald's / Starbucks 等の**全店舗網は、拠点と同じ経路で配らない**。
プロフィールが持つのは本社・地域本社・工場・研究所・物流施設。

**全店舗データは、正確なものが公表されている場合にだけ**、別ファイル
`data/companies/stores/<id>.json` として持ち、**利用者が「全店舗を表示」を押したときだけ**
読み、クラスタリングして描く。

⚠ **架空の店舗位置を生成しない。** 出典が無い企業には、そのボタンを出さない。

---

## 9. 実データで確かめる代表企業

指示書 §21 の一覧。`scripts/companies-audit.mjs` の検査 ⑳ がこの 19 社を名指しで見る。

Apple / Microsoft / Amazon / Toyota / Volkswagen / Tesla / TSMC / Samsung Electronics /
ASML / Siemens / Shell / Saudi Aramco / Nestlé / Novo Nordisk / Pfizer / JPMorgan Chase /
Walmart / Airbus / Boeing

「Apple では動くが製造業では役に立たない」を防ぐための一覧なので、**Toyota・Samsung・
TSMC・Siemens で工場と R&D が実際に出ることを見る。**

---

## 10. 出典の優先順位

1. 企業公式サイト
2. Annual Report / 10-K / 20-F / 有価証券報告書
3. 政府・証券規制当局・企業登記（**SEC EDGAR company facts** を実装済み）——財務の各欄は、対応する us-gaap タグを**全部**読み、期末日が最も新しい年次の値を採る（企業はタグを年によって乗り換え、古いタグは最後の値を残し続ける。先に答えたタグで止めると売上だけ古い年度になる）
4. **GLEIF**（LEI と法的所在地）
5. **Wikidata**（識別子・本社・業種・子会社・拠点の初期取得）
6. その他の信頼できる二次情報

⚠ **Wikipedia 本文の大量スクレイピングはしない。Google Maps 等の規約に反する取得もしない。**
現在の実装が実際に叩くのは **WDQS・wbgetentities・data.sec.gov・api.gleif.org の 4 つだけ**。

⚠ **プロフィールと拠点の上流は、全部ビルド時。** 実行時にブラウザが外へ出るのは 2 つだけで、
どちらも「事実を取りに行く」経路ではない:

1. **株価**（`js/companies.js`）— Edge Function `quotes-relay` 経由で Yahoo の
   鍵不要エンドポイントを読む。上流へ渡るのは**ティッカー記号と期間だけ**（`Architecture.md` §6.2）。
2. **ロゴの最終段**（`js/companies-ui.js`）— §4.3 の Commons ロゴを持たない企業に限り、
   Google の favicon にドメイン名だけを送る。取れなければモノグラムで、要求は出ない。

---

## 11. パイプライン

```bash
node scripts/companies/discover.mjs --target 540   # 母集合を決める → manifest.json
node scripts/companies/build.mjs                   # 事実を取る    → index.json + profiles/
node scripts/companies-audit.mjs --report          # 検査とカバレッジ表
```

`build.mjs` は `.cache/companies/`（追跡対象外）に上流の応答を貯めるので、
2 回目以降はネットワーク無しで走る。

### 11.0 毎週の再取得 — 一度撮った写真にしない

⚠ 実測（2026-10-03）: 533 件のプロフィールは**全部 2026-08-23 の一括取得**で、501 件が
`osmPending`、`build.mjs` を走らせる workflow は 1 本も無かった。

いまは [`.github/workflows/companies-refresh.yml`](../.github/workflows/companies-refresh.yml) が
**毎週月曜**に 1 バッチずつ組み直す:

1. [`scripts/companies/refresh-plan.mjs`](../scripts/companies/refresh-plan.mjs) がバッチを選ぶ
   ——**直した規則より前に作られ、SEC の財務値の年度が食い違うプロフィールが最初**（`SEC_NEWEST_ACROSS_TAGS_SINCE`。作り直されれば日付がそれを越えて自然に外れる）、**次に `osmPending`、次に古いプロフィール**。大きさは `BATCH`（根拠と失効条件はその定数の
   註）。⚠ **選ぶのは索引にある企業だけ**: `build.mjs` は同一 QID の 2 行を「全部の行を見て」
   1 つに畳むので、片割れだけのバッチは 2 社目のトヨタを出荷してしまう。
2. `build.mjs --only <バッチ> --osm-deadline <時刻>`。`.cache/companies` は run をまたいで運ぶ
   （osm.mjs は訊く前に保存済みの応答を全部読むので、バッチは累積する）。保存は**job が失敗しても**行い、
   OpenStreetMap には期限（workflow の `OSM_MINUTES`）があって、届かなかった企業は `osmPending` のまま出荷する
   ——⚠ 実測 2026-10-26〜11-09: Overpass が遅いだけで 90 分の timeout に 3 週続けて殺され、キャッシュも残らなかった。
3. `check:companies` を通ったバイトだけを bot の PR にし、`land-bot-pr` で着地させる。

各プロフィールは自分が組み立てられた日（`generatedAt`）を持ち、パネルの見出しが
「取得日」として出す（`osmPending` なら「OpenStreetMap の拠点は未取得」も）。
⚠ 鮮度表示の共通部品は別の作業（news-intelligence）が作っている。パネルの表示は
それまでの小さな自前表示で、統合は残課題。

### 11.1 OpenStreetMap が落ちているとき

⚠ **「OSM に拠点が無い」と「OSM に訊けていない」は別の主張で、片方だけがこちらのもの。**

Overpass の公開インスタンスは落ちる（実測: このラウンドの最中に `/api/status` すら
接続を拒否するようになった）。そのとき `build.mjs` は:

1. **12 回連続で失敗したら、その run では以降の問い合わせをやめる**（`BREAK_AFTER`）。
   落ちた上流に 533 回×リトライ梯子で当たり続けるビルドは終わらず、**終わらないビルドは
   「取れなかった」と言うビルドより悪い**——誰も出荷できないから。
2. 取れなかった企業のプロフィールに **`osmPending: true`** を立てる。
3. 監査が件数を報告する。

**再実行すれば埋まる。** キャッシュ済みの企業は数秒で素通りし、`osmPending` の企業だけが
問い合わせに行く。**コードの変更は要らない。** その再実行を週に 1 回走らせるのが §11.0。

⚠ **キャッシュの鍵は「訊いた質問」だが、データの鍵は「企業」である。** 問い合わせの形を
（8社まとめた正規表現 → 1社ずつの完全一致に）変えた瞬間、**保存済みの応答はどれも鍵が一致
しなくなり**、300社ぶんの取得済み施設が上流の停止中にディスクの上で眠っていた。だから
`osmFacilities()` は**何かを訊く前に、これまでに保存した応答を全部読んで QID で索引し直す**。
地物は自分がどの企業のものかを持っている——**どの質問がそれを返したかは、その事実の一部ではない。**
⚠ ただしこれは `osmPending` を消さない。古いバッチに地物が無かった企業は、
「訊かれて空だった」のか「訊かれていない」のかを区別できないため。**その企業自身の完全一致
クエリが走ったときだけ** pending が外れる。

⚠ OSM の transport は **curl**（`fetch` はフォールバック）。実測: Node の `fetch` が
`overpass-api.de` に 11 秒で connect timeout する一方、**同じ URL に同じ瞬間 curl は 2.1 秒で 200**
を返した。⚠ 問い合わせは **1 社 1 クエリ・完全一致**（`="Q95"`）。正規表現（`~"^(Q1|Q2|…)$"`）は
タグ値の索引を使えず、**1 クエリ約 2 分**かかる（完全一致は 2.1 秒。実測）。

---

## 12. 自動フレーミングの限界 — 球の上では、片側だけ大きい padding は使えない

⚠ **この節の最初の版は、機構を取り違えていた。** 「フレームは避けたが 144 px で描かれた」と
書いたが、本番で測り直したところ**フレーミング自体が起きていなかった**。実測値ごと置き換える。

### 何が起きるか（実測）

パネルの実寸（携帯で 662 px / 812 px）を padding として `forBounds` に渡すと:

| bottom padding | `forBounds` の答え |
|---|---|
| 30 | centre lat **10.8** — 拠点の真ん中 |
| 200 | centre lat **−52.9** |
| 400 | centre lat **−81.3** |
| 662 | **`null`**（拒否。例外も警告も無い） |

⚠ **`null` は例外ではないので、気づかずに素通りする。** そして `fitBounds` のフォールバックは
同じ padding で `TypeError: Cannot read properties of undefined (reading 'center')` を投げ、
`catch` が飲み込む。結果は**カメラが 1 ミリも動かない**——本番で 24 秒追跡して zoom も centre も
padding も一度も変化しなかった。33 拠点のうち 19 件が球の裏側に残った。**動かないフレームは、
避けきれていないフレームより悪い。**

⚠ そして 200 / 400 の行が示すとおり、**片側だけ大きい padding は「平らな地図」の発想**である。
`forBounds` はそれを**中心を動かすこと**で満たすので、球の上では対象が地平線の向こうへ回る。
bottom 504 を受け入れた版では、Toyota の **33 拠点が 33 件とも球の裏**になった（実測）。

### いま入っている作法

`_frame()` は理想の padding を**提案**として扱い、レンダラが受けない／受けても対象を見て
いない答えなら**素の padding へ降りる**:

1. `k = 1, 0.75, 0.5, 0.25, 0` の順に、理想と素の間を補間した padding を試す
2. `forBounds` が `null` / 非有限 / 極付近を返したら次へ
3. **答えの centre 緯度が拠点の centre 緯度から 30° 以上離れていたら次へ**
   （＝そのフレームは自分の被写体を地平線の向こうに置く）
4. どれも通らなければ、素の bounds で `fitBounds` — **とにかく動かす**

カメラの padding は借りたら `hide()` で**返す**（実測: 開く前 `{bottom:144}` → 閉じた後 `{bottom:144}`）。

### 実測される結果

| | 携帯 375×812 | デスクトップ 1280×800 |
|---|---|---|
| 採用された padding | `{30,30,30,30}` | `{30,30,30,30}` |
| centre | (11.4, 10.8) — 拠点の真ん中 | 同じ |
| zoom | 1.91 | 3.24 |
| 見える | 0（帯が 130 px しかない） | 4 |
| パネルの下／裏 | 7 | 2 |
| **球の裏** | **21** | **21** |

⚠ **球の裏の 21 件は投影の性質であってフレーミングの失敗ではない。** Toyota の拠点は経度で
267° に広がっており、**日本とカリフォルニアを同時に見ることはできない**。⚠ 以前この節が書いた
「デスクトップでは 25 件が可視」は**遮蔽を数えていない数字**だった（`project()` は球の裏の点にも
画面内の座標を返す。実測: Toyota 本社は centre から大円 111.3° なのに `(552, 331)` を返す）。

### 携帯で「その拠点を見る」経路は効いている

施設の行をタップする `focus(id)` は、パネルの実寸を padding に使い、**可視帯の中に置く**——
実測 Toyota 本社 `(187.5, 88.5)`・パネル上端 129.9・zoom 11。携帯で 1 つの拠点を見る経路は
こちらで、これは正しく動く。

⚠ **携帯のカメラ padding は [`js/mobile-ui.js`](../js/mobile-ui.js) が自分のシートと lock-step で
所有している。** 企業パネルは `.country-popup` という 2 枚目のシートで、`mobile-ui.js` はその
存在を知らない。開いた直後に padding を書き戻されるので、フレーミングは**シートの動きが
落ち着いてから**（520 ms）走る。ここを本当に直すには `mobile-ui.js` に「2 枚目」を教える必要が
あり、それは企業アトラスの依頼の範囲外（`AGENTS.md` §3.2）。

---

## 13. 企業が出てくるニュース（パネルの「ニュース」タブ）

`data/companies/index.json` は、ニュースの取り込み（`news-ingest` の `entities` 段）が見出しと説明文を照合する
**名簿**としても読まれる（公開サイトから取得。写しを作らない）。結果は `news_event_entities`（出来事 × 企業・
根拠の種類と文つき）で、パネルの「ニュース」タブと Atlas `news.company` がそれを読む。照合の規則・実測・
捕まえきれない形は [`NEWS-EVENTS.md`](NEWS-EVENTS.md) §16.4 が正本。
⚠ 索引の `n`（一般名）・`ln`（正式名）・`tk`（ティッカー）を変えると、照合の結果も変わる。

