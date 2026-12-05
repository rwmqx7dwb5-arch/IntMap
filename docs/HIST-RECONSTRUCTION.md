# 歴史地図の地方区分 — IntMap 自身による復元 (Reconstructed historical divisions)

> **正本はこの文書。** 既存の典拠（OpenHistoricalMap・出版者の歴史地図）が答えず、現代の区分を
> 遡らせることもできない地域・時代の第 1 級区分を、IntMap が**史実から組み立てる**ときの方法・形式・
> 判定基準・対象の選び方を持つ。実装は `scripts/build-hist-admin-recon.mjs`（→ `data/hist-admin-recon.js`）、
> 事実は `scripts/histrecon/dossiers/*.json`（調書）と `scripts/histrecon/meiji-*.json`（明治の府県）。
> 原則は `.agents/rules/historical-verification.md` §0（精度は絶対に妥協しない・調べて決まることを
> 不明で逃げない）。経緯と実測は開発記録（`node scripts/dev-notes.mjs --list` の hist-reconstruction）。

## 1. 方法 — 区分は「部品の和集合」、所属は 1 件ずつ出典つきの事実

- **部品（atom）**は、境界線が史実の線と一致する細かい単位。ある時点の区分は部品の和集合で、
  手で描かない・平滑化しない・補間しない。
- **所属**（どの部品がいつどの区分に属したか）は、法令・官報・公式の変更一覧・研究書などの
  出典を 1 件ずつ付けた事実。
- 部品の境界と一致しない史実の線（郡の一部だけの移動、後に引き直された線）は**描かない**——調書の
  `unresolved` に、何を調べたか・なぜ決まらないか・どの部品なら運べるかを書く。

| 部品の集合（`atomSet`） | 中身 | ライセンス | 使い道 |
|---|---|---|---|
| `ne-admin1@ca96624` | Natural Earth 10m admin-1（全精度・commit 固定） | パブリックドメイン | 現代の区分の「この形はいつからか」と、分割前の親区分（＝今の区分の和集合） |
| `ristat-1897-uyezd@v3` | ロシア帝国 1897 年の郡 824（RISTAT） | CC0（出典表示の依頼） | 県 = 郡の和集合。1897 年から前後へ、外周の変化まで |
| `gb-adm1@2026-10-06`・`gb-adm2@…`・`gb-adm3@…` | geoBoundaries gbOpen の各国 ADM1／ADM2／ADM3（データセットごとに commit 固定・`scripts/histrecon/atoms/geoboundaries-manifest.json`） | データセットごと（PD・CC0・CC BY・CC BY IGO・ODbL・CC BY-SA）。継承条項つきの部品から組んだ記録はその条件で提供（LICENSE §5、記録ごとの `sources[].offeredUnder`） | 今日の郡・市町村の和集合として、それより前の州・県。郡境がその期間に引き直されていないことを変更一覧で示せる所だけ |
| `au-cadastre@2026-12-02` | 植民地期からの地籍区分を州別の `group` で扱う。NSW Spatial Services の郡 141 と、Tasmania の the LIST の land district 20（郡 18 と同じ名前・同じ境界、ほかに Flinders・King）。Victoria はメルボルン大学に関連する ArcGIS Online アカウント `athomas3_UOM` が公開した郡 37 で、測量年月・方法の記載はない。郡の記事と 1876 年の郡の地図で所属を独立に確認できる 1,787 parish のうち 1,777 が公開形状と一致した（`scripts/histrecon/sasia-oceania/vic-parish-county.json` の `check`）。ArcGIS の配信には commit がないため、読んだ集合の SHA-256 を `scripts/histrecon/atoms/au-cadastre.mjs` に固定する | NSW は CC BY 4.0、Tasmania は CC BY 3.0 AU、Victoria は記載なし（`unknown`） | 1901 年より前の植民地の第 1 層は、植民地期の国勢調査の集計単位である郡。NSW・Tasmania は設置から連邦成立（1901-01-01）まで、今と同じ所を公開地籍の線で描く（§0b）。Victoria は官報にある 1853 年の正式画定と 1870・1871・1873・1881・1894 年の境界変更で該当期間を分け、当時の線を確認できていない期間は後世の形状を `approximate` とし、官報と根拠を記録する。郡の存在を確認できる以前は、先行する牧畜区などの線を運ぶ部品がなく `unresolved` とする |
| 明治（`scripts/histrecon/assembled/meiji.mjs`） | 国土数値情報 N03 1920 年の郡・町村（CC BY 4.0 相当）と e-Stat 2020 小地域の大字（政府標準利用規約 2.0・CC BY 4.0 互換） | 同左 | 府県 1871-12 → 1890-12（試作として承認済み） |

### 現代の区分を部品にするときの 2 つの形

1. **この形はいつからか**: 今の区分の外周が最後に変わった日から、その区分を描く。証拠は「その日以後、
   外周に触れる変更が 1 件も無い」ことを示す完全な変更一覧。名前の設立日（Wikidata の P571）ではない。
2. **分割前の親**: 新しい区分が 1 つの親から丸ごと切り出されたなら、それ以前の親は「今の親 ＋ 子」の和集合。
   複数の親から切り出された・一部の郡だけ動いた、なら和集合では書けない（細かい部品が要る）。
- ⚠ Natural Earth の区分は国によって**過去のある時期の配置**である（例: スーダンの 17 州は 2012-01-10 から
  2013-07-13 までしか存在しない）。始まりだけでなく**終わりの日**も史料で決める。
- ⚠ 1 つの国の 1 つの時点では**部品の集合を 1 つだけ**使う（出版者の違う部品を混ぜると継ぎ目に隙間と重なりが出る）。geoBoundaries は同じ国でもレベルごとに出版元が違い線が入れ子にならない（ウガンダ: ADM1 は OpenStreetMap、ADM2 は Wikimedia Commons）ので、レベルごとに別の集合である。
- ⚠ **同じ土地・同じ日を 2 本の調書が描いてはならない**——組み立て器が拒む: 同じ集合では同じ部品の scope の重なり、違う集合では同じ今日の国（`atomCountries`）の scope の重なり。新しい部品で過去へ延ばすときは、既存の調書の `scope.from` の前日で `scope.to` を切る。
- ⚠ **国境の辺だけは別の記録の線で切ってよい（`clipTo` と span の `edge`）。** 細かい部品の集合は内側の線が正確でも、
  国境では主張線や後に条約で動いた線を持つことがある（中国の県の部品はアルナーチャル・プラデーシュに約 65,000 km² はみ出す）。
  調書は全世界の部品集合を国境の典拠として宣言でき（`"clipTo": {"atomSet": "ne-admin1@…", "country": "CHN", "why": "…"}`）、
  `edge` を持つ区間の形は「部品の和集合 − 他国の地物（`keep` に挙げた国を除く）」と「`edge.atoms`（その単位の典拠側の地物）のうち
  どの部品も覆わない土地で、他国の地物と頂点を共有する片、またはどの部品にも触れない島」の和になる。⇒ 他国との辺は典拠の線、
  自国の単位どうしの線と海岸線は部品の線。`keep` は、日付のある事実で典拠が誤り部品が正しいと示せる隣国（中国の対ロシア国境
  2008-10-14 以降、対ベトナム国境 2010-07-14 以降）。これは 1 時点 1 部品集合の規則を国内では破らない——国内の線はすべて部品の線で、
  削る部分は部品の内側、足す片はすべての部品の外側にあり、同じ時点の 2 区間が同じ典拠の地物を取ることは組み立て器が拒む
  （`edgeProblems`）ので、導出は重なりを足さない。行の出典には導出であることが書かれる。典拠の集合はパブリックドメインの
  Natural Earth に限る（他国の地物が要るので全世界の集合であること、組み立て器が確かめる）。
- ⚠ **記録にある小さな付け替えは、省を丸ごと止める理由にならない。** その差が省の面積の 1% 未満で、日付と大きさが記録で言えるなら、今の郡の和集合で描き、`dateNote` に「今の郡の和集合であり、○○（日付・規模）の分だけ実際の線と違う」と書く（中国 1958–79 年の江蘇・山東・安徽・湖北ほか）。差が大きい所（今の郡の部品が別の国の土地を含む、数万 km² が動く）は描かず `unresolved` に残す。
- ⚠ **今日の郡は今日の線である。** ある期間の区分を今日の郡の和集合と書けるのは、その区分の外周に乗る郡境がその期間ずっと同じ線だったと変更一覧で示せるときだけ（郡がのちに分割されたのは構わない——和集合は変わらない）。

## 2. 判定基準（試作と同じ 4 つ ＋ 地図との突き合わせ）

| | 基準 | 測る所 |
|---|---|---|
| ① | 独立した正解との一致（史実どおりの差を除く） | 明治: 1920 年の府県・旧国との IoU。他は区分数と変更一覧の整合（独立した幾何の正解がある所で追加） |
| ② | 史料が述べる区分数との一致 | `dossier-check.mjs`（`counts`） |
| ③ | 各時点で各部品がちょうど 1 つの区分に属す（または「国外」「未解決」と名指し） | `dossier-check.mjs` |
| ④ | 所属 1 件ごとの出典 | `dossier-check.mjs`（`sources`） |
| 検査 3 | その土地がその日、地図上で 1 つの政体の中にある | `build-hist-admin-recon.mjs`（穴埋め記録と同じ判定を import） |
| 検査 4 | 日付つきの記録（OHM・出版者）が答える所では譲る | 同上（`answeredSpans`、共有の譲り方） |

**優先順**: OpenHistoricalMap ＞ 出版者の記録 ＞ **この復元** ＞ 現代の区分の遡及（`data/hist-admin-fill.js`）。
穴埋め記録は復元に譲る（`recordFiles()` が `reconstructed` の記録を読む）。
⚠ **調べたが決まらない土地にも譲る。** 調書の `unresolved`（部品と期間を名指したもの）は「この土地のこの期間、線は史料で決まらない」という調査結果であって「誰も答えていない」ではない。組み立て器はその土地と期間を書き出し（`scripts/histrecon/withheld-file.mjs` が場所を決める・リポジトリの外の部品のキャッシュ）、穴埋め記録はそれを描かれた行と同じく復元の記録として読んで譲る——今日の線を当てない。無ければ穴埋め記録の組み立ては止まる。実測（2026-10-06）: これが無かった間、穴埋め記録はカザフスタンの 1997 年の州合併の前に合併後の州を、ジョージアの州を 1995-01-01（最後の州の設置は 1995-12-19）から、モルドバの郡を 2003-01-01（施行は 2003-03-21）から描いていた。

**門は部品を取りに行かない。** ③ に要るのは国の部品の一覧（ID）であって形ではない。組み立て器が読んだ一覧を `scripts/histrecon/atoms/catalogue-lock.json` に書き、`npm run check:histrecon`（CI が毎回走らせる）はそれだけを読む。調書が一覧に無い集合・国を名指せば、門はネットワークへ戻らずに「組み立て器を走らせよ」と落ちる。

## 3. 調書（dossier）の形式

`names.en` と `names.ja` には名前そのものを記す。所属・適用年・分割前後は既存の所属・日付・根拠に記録し、同名の単位は `id` で区別する。`check:histrecon` はこの用途で付けた括弧書きを検査する。出典側の `names.local` は原文のまま運ぶ。名称の原則は [歴史地図の恒久指示](../.agents/rules/historical-verification.md#4d-地名にはその時代の地名を載せる) が正本。

`scripts/histrecon/dossiers/<ISO3>[-<地域>].json`。1 国（またはロシア帝国の 1 地域）1 ファイル。

```json
{
  "country": "DZA", "atomSet": "ne-admin1@ca96624",
  "atomGroups": ["(任意) 部品の一部だけを扱うとき — ロシア帝国の 1897 年の県名など"],
  "scope": { "from": "1984-02-04", "to": "2019-12-31" },
  "polityNote": "どの政体の区分か",
  "units": [ { "id": "…", "names": { "en": "…", "ja": "…", "local": "…" }, "wikidata": "Q…",
      "spans": [ { "from": "1984-02-04", "precision": "day", "to": "2019-12-18",
          "atoms": ["DZA-…"], "sources": [ { "url": "…", "title": "…", "says": "短い要約", "accessed": "2026-10-05" } ],
          "dateNote": "公布日と施行日の違い・旧暦の原日付など" } ] } ],
  "events": [ … ], "counts": [ { "date": "…", "n": 48, "sources": [ … ] } ],
  "atomsOutside": [ { "atom": "…", "from": "…", "to": "…", "why": "その期間その国の施政下に無い" } ],
  "unresolved": [ { "what": "…", "unit": "…", "atoms": ["…"], "from": "…", "to": "…", "why": "…", "checked": ["…"], "needs": "運べる部品" } ]
}
```

- **輪郭が近似の span（`line`）。** 単位・名前・日付・おおよその広がりは述べられるが、境界の一部が後年の法律で確定したために当時の線が確定しない（今日の線を遡らせて描く）span は
  `"line": { "certainty": "approximate", "note": "何が確定していないか（8 語以上）" }` を持つ。`note` が空だと調書の門が赤になる。値は `approximate` だけ。ビルドは行の日付記録へ `line` を載せ、
  出所カードの「輪郭」行と Atlas 向けの `approximateOutline`（`js/place-history.js`）がそれを述べる——**ロス・アンデス領のように移管が確かな所は、その移管の日で span を切る**（近似の線は『単位が当時その土地を持っていた』ことを述べるだけで、移管は述べさせない）。
- **緯線・経線で定められた境界（`clipBounds`）。** 法令や条約がその期間の境界を座標で定め、現代の部品がその線をまたぐ場合は、span の `sources` に根拠を載せ、西・南・東・北の順の十進度で残す範囲を指定する。概要と詳細はいずれも同じ範囲との積集合を描く。モロッコとスペイン領サハラの北緯27度40分の線には、この方法を用いる。
  `clipAtoms` に同じ span の部品を指定すると、その部品だけを座標で切ってから他の部品と結合する。1914 年以後のサハリン州では、島の部品に北緯50度を適用し、編入された大陸側のウダ郡は全域を保つ。
- **配信先を指定する span（`delivery`）。** 同じ調書で行政区分の推移を照合したうえで、対象の span を登録済みの地域の束から配信できる。北樺太の新規輪郭はシベリアの束に元の精度で収録し、既存の大域詳細索引を使う行は従来の束に置く。
- **主権と実効統治（`authorities`）。** 同じ土地で行政を行う主体と法的に領有する主体が異なる場合は、同じ span に出典付きの `administration` と `sovereignty` を記録できる。それぞれの `state`・`areaName` に `en` と `jp` を置き、`source`・`url` を添える。実効行政の輪郭は、同格で同じ統治主体を明記した地物が標本の少なくとも 90% を覆う場合に譲る。輪郭の出典カード、その地点の歴史、Atlas が同じ記録を読む。
- 日付は ISO。`to` は**排他的**（その日にはもう無い）。年・月までしか確定しないものは `"1984"`・`"1984-02"` と
  書き `precision` を合わせる（日を作らない）。ロシアの法令は**旧暦（ユリウス暦）を新暦に換算**し、原日付を `dateNote` に残す。
- 今日の国境をまたぐ単位（オスマンのヴィラーエト・清の省・英領インドの州）は、`country` に 3 文字の政体キー（`OTT`・`QNG`・`BRI` …、既存の ISO3 と衝突しないもの）を置き、`"atomCountries": ["TUR", "SYR", …]` で部品を取る国を列挙する。③ 分割はその国々の部品全部について判定する（政体の外の部品は `atomsOutside` に期間つきで）。
- 国の一部だけを扱う調書（日本の自治体のうち琉球・奄美だけ、など）は `"atomIds": [...]` でその部品を列挙する。③ はその部品だけで判定し、
  同じ部品の集合の別の調書とは部品ごとに重なりを判定する（部品が同じ group を持ち `atomGroups` で分けられないとき）。
- `says` は出典が述べることの短い要約（長い引用をしない）。Wikipedia は版（oldid）を固定して引く。

## 4. 対象の選び方（2026-10-05 の全世界調査）

**自作するのは「既存の再配布可能な典拠では埋まらない所」だけ。** 取り込めば埋まる所は対象外（取り込みの作業）:

| 対象外（取り込みで埋まる） | 典拠とライセンス（一次資料で確認） |
|---|---|
| フランスの県・郡・小郡 1870–1940（年ごと） | TRF-GIS（Victor Gay）Harvard Dataverse `DVN/ULQYM5`（県）— CC BY 4.0。⚠ 県は取り込み済み（`scripts/histsurveys/trfgis.mjs` → `data/hist-admin-surveys.js`）。郡・小郡は別のデータセット（TRF-GIS Dataverse の Arrondissements・Cantons） |
| イタリアの県・郡・コムーネ 1861–1981 | Istat「Confini statistico-amministrativi: analisi storica」— CC BY 4.0 |
| スペイン 1785–89 の州 | UAM「Nomenclátor de Floridablanca」— CC BY 4.0 |
| 朝鮮 1910–45 の道・府郡・邑面（変更履歴つき） | 国史編纂委員会 歴史地理情報 DB（data.go.kr 15080854）— 公共著作物 第 1 類型 |
| 英領・仏領アフリカ 20 植民地の行政単位（1898–1963 の断面） | Müller-Crepon, Harvard Dataverse `DVN/9JI06R` — CC0 |
| アナトリアの郡 1893 頃 | Amasyalı「ottoman-anatolia-schooling-hgis」— CC BY 4.0（README）。⚠ いまは復元の部品集合 `oak-kaza@d897044`（1891–1907 年のアナトリアの州を郡の和集合で）として使っている。なぞりの位置合わせで海に出た部分は陸地で切り落とす（`scripts/histrecon/atoms/ottoman-anatolia-kaza.mjs`） |

**使えない典拠（再配布不可）**: CHGIS（V4–V6・非商用・再配布禁止）と、その派生——Virtual Shanghai「Prefectures in 1909 Qing China」は CC0 と表示されるが、配布 zip の処理履歴が CHGIS V6 の 1911 年府界の融合（`Dissolve v6_1911_pref_pgn_utf`）であることを述べる（2026-10-06 確認）。上流の再配布禁止は下流の CC0 表示で消えない、GADM、SHRUG（CC BY-NC-SA）、
India State Stories の形状（ライセンス無し）、THCTS（台湾、CC BY-NC-SA・国内限定）、IPUMS の境界、
Berkeley/China Data Center、UN SALB。
さらに 2026-11-20 に確かめたもの（出典は `dev-notes/2026-11-20-hist-admin-coverage.md`）: Stanford「Provincial Boundaries, China, 1820」
（CC BY 3.0 表示）は属性の列が CHGIS の列（`SYS_ID` `NAME_PY` `NAME_CH` `NAME_FT` `OBJ_TYPE` `GEO_SRC` `COMPILER` `GEOCOMP` `CHECKER` `ENT_DATE`）と一致し、1820 年は CHGIS の
断面の年でもあるのに、出自を述べない——派生と見て使わない（上の Virtual Shanghai と同じ形）／Harvard Imperiia GIS（1820 年代のロシア帝国の県。CC BY-NC-SA 4.0）／IPUMS International の境界（規約が
商用と再配布を禁じる）／CShapes 2.0（論文は CC BY-NC）／aourednik「historical-basemaps」（GPL-3.0・出典が個別に無く国の単位）。
⚠ **使えるが、求めている線ではないもの**: CONICET「Base cartográfica de departamentos … 1869 a 2022」（CC BY 2.5 AR・Rodríguez 2022/2026v2）。アルゼンチンの県を国勢調査年（1869・1895・
1914・1947・1960・1970・1980）の線で述べるが、作者自身が「現在の線から過去へ、変わったと確かめられた縁だけ編集する」方法（adelante hacia atrás）と述べる——つまり州と州の境の
うち後年の法律（1969–83）で固定された所は、国勢調査年の線として今日の線が運ばれているだけで、ARG.json が「当時の線は確定していない」と書く所を解かない。州・領土を和集合として描くと、
その運ばれた線を史実として主張することになるので、組まなかった。国勢調査年に**変わったと確かめられた**所（ロス・アンデス領 1900–43、コモドロ・リバダビア軍事地帯 1944–55、
ティエラ・デル・フエゴの南極区分 1947）だけは、このデータの 2 つの断面の差が史実と一致する（測定は開発記録）。
**アルゼンチンの 1884–1983 年の州は 2026-11-20 から `ARG.json` が `line.certainty: approximate` の span として描く**（利用者の判断: 存在と日付は法令で確かで、不確かなのは州境の一部の線だけなので、近似と明示して描く。ロス・アンデス領 1903–43 の移管は日付で切る）。
⚠ **IntMap は営利である**（利用者 2026-10-06）。非営利に限る条件の典拠は、再配布できても使えない——国立歴史民俗博物館
「旧高旧領取調帳」データベース（利用規程が営利目的を禁じる）と、その領主の列を転載した Kyudaka_agrivillage（作者の
CC BY-SA は上流の禁止を外さない。村の位置と農業集落の対応は作者の作業なので使える）。

**部品として使えないと実測した geoBoundaries のデータセット**（名前と形が一致しない・線が公表値と大きく食い違う。
各調書の `unresolved` が測った数字を持つ）: BFA ADM3（2007、「Ouagadougou」の形が約 150 km 離れた所にある）、
COG ADM2（名前と形が入れ違い、Brazzaville が約 6,000 km²）、GNB（Bissau 自治区が公表面積の 2.4 倍）、
GEO ADM2（OSM との IoU 0.42–0.77、市が郡に吸収）、ARM ADM2（時期不明の raion、面積が最大 40% 合わない）、
NAM ADM2（Swakopmund が Hardap にある）、TKM ADM2（ラベルの一部が不正確——州のまとまりと面積は合うので州単位では使う）、
KGZ ADM1（Toguz-Toro 郡をナルン州側に入れている）、EGY ADM2・IRQ ADM2（県の面積が公表値と合わない）、EGY ADM1
（OpenStreetMap 2017。CAPMAS の公表面積との比がアシュート 0.54・ギザ 2.91・ルクソール 4.13 など、±5% に収まるのは 27 県中 9 県。
ADM2 の県ごとの和集合とも互いに合わない——2026-11-17 実測、`EGY.json` の `unresolved`）。

**自作で埋める所と、その順序**（未被覆の面積 × 精度を落とさず組めるか）:

1. 現代の区分の日付と分割前の親（`ne-admin1`）— 中国・アルジェリア・コンゴ民主共和国・スーダン・イラン・
   サウジ・リビア・インドネシア・アルゼンチン・トルコ・エジプト ほか約 80 か国。1950–2019 年の未被覆の大半。
2. ロシア帝国の県（`ristat-1897-uyezd`）— 1886–1914 年の最大の空白。
3. 明治の府県（試作）。
4. （2026-10-06 に組んだ段）今日の郡・市町村（geoBoundaries）を部品に、各国の `ne-admin1` 調書より前へ——
   ナイジェリアの州 1961–、ガーナ・マリ・セネガル・コートジボワール・ウガンダ（1962–）・タンザニア・アンゴラ・
   ザンビア・ジンバブエ・モザンビーク（1954–）・スーダンと南スーダン（1948–）・チャド・トルコの県 1957–・
   イラン 1986–・タイ 1947–・ベトナム 1976–・ミャンマー 1937–・ロシア連邦構成主体 1991–2008・カザフスタン 1991–・
   中華人民共和国の省 1958–79 と 2008–2019（国境の辺は Natural Earth の線）・英領インドの州 1886–1947・アナトリアのオスマンの州 1891–1907 ほか約 140 本。
5. （次の段）部品の線が当時の線と一致すると示す変更一覧が揃えば描けるもの——各調書の `unresolved.needs` が
   必要な部品と史料を名指す。とくに: 村・集落単位の部品（セネガルの村落共同体・モルドバのコミューン・
   タイの tambon）、OpenStreetMap の関係から作る今日の精密な境界（ジョージア・アドジャラ）、
   植民地期の法令の附表（ニジェール 1961・コートジボワール 1986・アンゴラ 1960 の concelho）。

**府藩県期（1868–1871）**: 藩・府・県は第 1 級で、村の和集合として組める（旧高旧領取調帳が村→領主を与え、
土佐で旧国との IoU 0.996、播磨 0.987）。⚠ しかし営利で使える村→領主の典拠が今は無い——歴博のデータベースは上のとおり、
営利利用できる明治大学図書館本（パブリックドメイン・明治大学図書館所蔵の明示と加工の明示が条件・4,429 コマ）は公開画像の
解像度では翻刻が 2 回の読みで村名 98.8%・石高 89.9%・領主 81.3% しか一致しない（`scripts/histrecon/kyudaka-meiji-pilot.json`）。
高精細な画像（明治大学への照会）と互いに独立した 3 人読み・郡の村数と石高の合計による検算が揃うまで出荷しない。
1871–1890 年の府県を組む際、旧村の所属を確定できない場合は、その旧村を含む 1920 年時点の町村など、
判断が未確定の部品だけを保留する。郡を丸ごと使う区間で一部の町村だけが保留に当たる場合は、郡を町村に分け、
所属が確定した部品で府県を組む。判定の根拠と、保留した部品・面積は組み立て報告に残す。
1891–1943 年の府県は `scripts/histrecon/assembled/fuken-1891.mjs`（1920 年の町村の和集合）。
部品の集合が当時の土地を持たないときは `scripts/histrecon/annex/<KEY>.json`（`scripts/histrecon/annex.mjs`）が、別の部品の集合から
環 `within` の内側に外環が丸ごと入る多角形だけをその単位の区間に足す（和集合の外に並べ、切らない）。N03-1920 は 1950 年の
市町村で編まれていて択捉より北東の町村を持たないので、1891〜1943 年の北海道庁に得撫島から占守島までの千島（1875 年の条約で
日本領、1945 年まで）を geoBoundaries の北千島・千島の郡から足す。千島国・根室国は北海道庁の中の地理的な国で、第1級区分ではない。

**精度を保って組めない所（調べ尽くした結果）**: ムガルのスーバ（測量された線が無い）、オスマンの 16–19 世紀の
エヤレト・アラビアとリビアのヴィラーエト（線が引かれていない）、オスマン期のシリア・イラク・アラビアのヴィラーエト
（今日の郡の線が当時の県境と一致すると示す変更一覧が無い）、カージャール朝のイラン（1907 年法の郡の一覧と 1911 年の
区分図が手に入らない）、1708 年以前のロシアの郡と 1775 年以前の旧県（郡の一部が魂数で振り分けられた）、
1708–1822 年のシベリアの県（要塞線・ゴルビツァ川の条約線が 1897 年の郡を横切る）、清の内モンゴルの盟旗（今日の旗が当時の範囲を運ばない）、満洲国の省（再配布可能な形が無く、戦後に郡界が大きく引き直された）、清代台湾の番界、
1500 年より前のほぼ全域（線を運ぶ部品が無い）、先史・文化圏の「政体」（区分が存在しない）。

## 5. 地域ごとのファイル（複数のセッションが同時に作業するための形）

復元は 1 つの記録だが、**ファイルは地域ごとに分かれる**。地域の調書は `scripts/histrecon/dossiers/<region>/*.json`
に置き、`data/hist-admin-recon-<region>.js`（`window.__HISTADMRECON_<REGION>`）に組まれる。地域を持たない調書は
`data/hist-admin-recon.js` に組む。記録の一覧と所属階層は `js/border-coast.js` の `HIST_ADMIN_GAP_RECORDS` が持つ。描画と出典索引は全階層の一覧を使い、第1級の穴埋めとその検査は第1級の部分 `HIST_ADMIN_GAPS` を読む。

- **地域を足す**: `js/border-coast.js` の `RECON_REGIONS` に 1 語足し、`scripts/histrecon/dossiers/<region>/` を作る
  （片方だけだと組み立て器と門が落ちる）。組み立て器は `export const REGION = '<region>'` を持てば、その地域に入る。
- **組む**: `node scripts/build-hist-admin-recon.mjs --region <region>`（最上位は `--region top-level`）。その地域の
  ファイル・部品の一覧（`scripts/histrecon/atoms/catalogue-lock-<region>.json`）・調べたが決まらない土地の分だけを書く。
  行の期間と形式検査から地域別の来歴を生成する。来歴だけを取り直す場合は `--refresh-governance --region <region>`。
  全部を組むのは引数なし（2026-12-02 実測で 1 時間を超える）。
- **門**（`npm run check:histrecon`）は全地域の調書と全ファイルを一緒に判定する: 同じ土地・同じ日を 2 本の調書が
  描かない（地域をまたいでも）、記録の鍵（調書のファイル名）は全地域で一意、ファイルの各行はその地域の調書が述べる
  期間の内。
- **調べたが決まらない土地**は地域ごとの分（`recon-withheld.<region>.json`、部品のキャッシュ）を組み立て器が 1 つの
  ファイルに併せる。ある地域の分がこのマシンに無ければ併せずに止まる（その地域を一度 `--region` で組む）。
- 現在は、`east-asia` に中国・日本・朝鮮・モンゴル・台湾の調書と、1871–1890 年・1891–1943 年の日本の府県の組み立て器が入る。
- モンゴルの1931〜94年の州級輪郭は、出典で確認した所属に沿って現郡・区を集めた概略。1950年のソ連測量図、1959年のモンゴル科学研究所図、1978年のCIA図のデジタル化資料を独立照合に使う。1959年資料は北のスフバートル県都と東のスフバートル県に同じ県名を付し、1978年資料にはダルハン・エルデネトの市域が収録されていない。セレンゲ再置の222号は1959年12月31日付で、その日だけ施行時点を保留する。エルデネトの独立市化は266号第1・2項に従い1976年1月1日施行とする。1977年には全国の州・郡界が再承認されているため、1978年図を1975年へ遡及しない。
  [1950年図](https://geodata.lib.utexas.edu/catalog/berkeley-s7rt29) · [1959年図](https://geodata.lib.utexas.edu/catalog/berkeley-s7p68r) · [1978年図](https://geodata.lib.utexas.edu/catalog/berkeley-s7gm5w) · [セレンゲ土地庁](https://selenge.gazar.gov.mn/?p=1111) · [266号本文](https://nli.gov.mn/wp-content/uploads/2025/02/2021-3.pdf#page=121) · [地籍・測地庁の境界調査沿革](https://www.gazar.gov.mn/service/land-organization)
  `sasia-oceania` はオーストラリア植民地期の郡を収録する。

**中華人民共和国の省級単位（1949–58）**。 `CHN-provinces-1958.json` に、熱河・察哈爾・綏遠・平原・西康・松江・遼東・遼西・寧夏省・川東西南北・蘇北蘇南・
皖北皖南を足した（区画地名網の年ごとの頁）。郷・村の移管は省の面積の 1% に満たないので今日の県の線で描き、区間の注に名指す。
中央直轄市の 1950 年代の市域は今日の区の和集合でないので、その区で概略として描く。新疆とチベットは国境の辺を Natural Earth から取り（`clipTo`）、
1949–2019 年を描く（条約で動いた土地は新疆の 0.2% 未満、注に名指す）。アクサイチンを横切る新疆とチベットの線（和田県・日土県）は今日の県の線で、概略と示す。

朝鮮の復元は当時の所属を現代の郡で近似する。白頭山天池の東側では、1962年署名の条約が定めた陸上経路を現代の郡外周から同定し、当時の国境に見える行政線の重ね描きを避ける。区分の面・名前・出典と、当時の政体を描く資料はそれぞれ参照できる。 [米国国務省地理局の1962年6月の調査図](https://library.law.fsu.edu/Digital-Collections/LimitsinSeas/pdf/ibs017.pdf) [中朝国境条約第1条](https://zh.wikisource.org/w/index.php?oldid=2164573)
  読んでいるので、まだ最上位）。

### 千島・南樺太の下位区分

区分の根拠を [千島の調書](../scripts/histrecon/districts/east-asia.json) と [南樺太の調書](../scripts/histrecon/districts/karafuto.json) に記録する。形状の出典・利用条件と行政史料は各行の出典カードで確認できる。配布は千島の [第2級](../data/hist-admin-recon-east-asia-a2.js)・[第3級](../data/hist-admin-recon-east-asia-a3.js)、南樺太の [第2級](../data/hist-admin-recon-karafuto-a2.js)・[第3級](../data/hist-admin-recon-karafuto-a3.js)。

- 北部3郡と国後・色丹の島を geoBoundaries RUS ADM2 の固定版から選び、史料に従って郡に割り当てた。牟知列岩と国後・色丹の付属島は、海図で島を照合して OpenStreetMap の固定海岸で補った。輪郭の帰属は OpenStreetMap contributors と Wambacher。ODbL 1.0 で提供する。 [形状データ](https://github.com/wmgeolab/geoBoundaries/blob/9469f09/releaseData/gbOpen/RUS/ADM2/geoBoundaries-RUS-ADM2.geojson) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) · [『法令全書 明治9年』](https://dl.ndl.go.jp/pid/787956/1/53) · [外務省の管轄表](https://www.mofa.go.jp/mofaj/erp/rss/hoppo/page1w_000024.html)
- 南部の区分の輪郭は CODH の『歴史的行政区域データセットβ版』（doi:10.20676/00000447）の個別自治体GeoJSONを使用し、行政区分と時期を官報と照合した。CODH が示す原資料、筑波大学の行政界変遷データベース、照合用の国土数値情報 N03 を図形と行政史料の出典欄で区別する。1924年・1933年の個別形状ファイルはいずれも個別GeoJSONの形状は輪郭ごとに CC BY-SA 4.0 を指定している。 CC BY-SA 4.0 で独立に提供する。 [CODH](https://geoshape.ex.nii.ac.jp/city/) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)、[筑波大学](https://giswin.geo.tsukuba.ac.jp/teacher/murayama/data_map.html)、[国土交通省 N03](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2015.html)、[大正12年の官報](https://dl.ndl.go.jp/pid/2955319/1/8)
- 南樺太では1924年4月1日施行の改定から12月25日施行の次の編制まで、16郡・9支庁と富内・鵜城・散江の3村を描く。原図の郡境を法規・測量図に照合し、郡を管轄表で支庁へまとめた。3村は官報がそれぞれ郡一円を指定した。海馬島・海豹島には現代の実海岸を使う。本島は当時の図の位置合わせで、独立海岸点の誤差はRMS 1.73 km、最大6.10 km。 [国立公文書館所蔵資料](https://www.digital.archives.go.jp/item/1228954) · [樺太庁法規](https://dl.ndl.go.jp/pid/1445880/1/10) · [拓殖大学図書館『樺太廳治要覽』](https://opac.lib.takushoku-u.ac.jp/kyugaichi/htmls/pages/krf_map.html) · [12月の編制を記録する官報](https://dl.ndl.go.jp/pid/2955872/1/3)

### 西オーストラリアの道路区

1888年道路法の道路区は地方行政の単位。オーガスタ、コテスロー、ミニリャ、サウスパースの4区について、1900年官報の施行日と外周を官製図および地籍図で照合した。植民地時代は第1級、1901年1月1日の連邦成立からは西オーストラリア州の下の第2級として扱う。サウスパースの1902年2月21日の自治体移行は、官報にある地番の外周が前後で一致する。調書は各区の出典・施行日・近似の根拠を持つ。 [調書](../scripts/histrecon/districts/western-australia.json) · [第1級配布](../data/hist-admin-recon-western-australia-a1.js) · [第2級配布](../data/hist-admin-recon-western-australia-a2.js) · [1905年官製図](https://purl.slwa.wa.gov.au/slwa_b2158771_2) · [サウスパースの地籍図](https://purl.slwa.wa.gov.au/slwa_b1631345_1.pdf?force=#page=43)

陸上の行政境界と海岸を線の根拠ごとに記録した。ミニリャの官製図から読んだ内陸境は、独立した二つの地物と8.0〜15.1 kmの差がある。物理的な海岸は取得できた最古の Digital Earth Australia 平均海面海岸線（1988年、CC BY 4.0）で近似する。 [Geoscience Australia](https://www.dea.ga.gov.au/products/dea-coastlines) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

キンバリー金鉱地、西キンバリー、東キンバリーの3道路区は、1887年2月10日官報と1898年道路区図を照合して収録した。東キンバリーは1896年9月4日にウィンダム、キンバリー金鉱地は1915年1月8日にホールズ・クリークへ改称した。1901年1月1日の連邦成立日に、同じ図形を第1級から西オーストラリア州の下の第2級へ引き継ぐ。西キンバリーは1901年11月15日、ウィンダムとホールズ・クリークは1918年7月19日の区域改定を、それぞれ今回の形状の終了日とする。 [史料・照合記録](../scripts/histrecon/districts/wa-kimberley-reconstruction.md) · [調書](../scripts/histrecon/districts/western-australia-kimberley.json) · [第1級配布](../data/hist-admin-recon-western-australia-kimberley-a1.js) · [第2級配布](../data/hist-admin-recon-western-australia-kimberley-a2.js)

陸上の法定界は官報が指定する緯線・経線に従い、東キンバリーの北端と島の範囲は1878年および1890年の植民地境界規定を照合した。海岸は Geoscience Australia の GEODATA COAST 100K 2004（平均高潮線、CC BY 4.0）を使用し、歴史上の海岸を近似する。潮汐水路、マングローブ、河口には当時との差があり得る。1900年時点の3区は地図の球面計算で349,737 km²、WGS 84楕円体で約347,811 km²。 [1887年官報](https://www.legislation.wa.gov.au/legislation/prod/gazettestore.nsf/FileURL/gg1887_007.pdf/%24FILE/Gg1887_007.pdf?OpenElement=#page=6) · [1898年道路区図](https://purl.slwa.wa.gov.au/slwa_b1785522_3) · [GEODATA COAST 100K 2004](https://ecat.ga.gov.au/geonetwork/srv/api/records/a05f7892-eae3-7506-e044-00144fdd4fa6)

バンブー道路区は1896年9月4日、ヌラジン道路区は1898年7月8日から、1904年3月18日の境界改定前までを収録する。1901年1月1日の連邦成立日に、同じ形状を植民地の第1級から州の下の第2級へ引き継ぐ。両区は官報に従い、マウント・エドガーから東経129度まで約916.88 kmの緯線を共有する。ヌラジンの同山以西は1898年12月31日官製図から読み取った概略で、測量点と原図の差を記録した。バンブーの本土海岸は豪州地球科学庁の海岸データ（CC BY 4.0）を使用する。 [史料・照合記録](../scripts/histrecon/districts/wa-nullagine-reconstruction.md) · [調書](../scripts/histrecon/districts/western-australia-nullagine.json) · [第1級配布](../data/hist-admin-recon-western-australia-nullagine-a1.js) · [第2級配布](../data/hist-admin-recon-western-australia-nullagine-a2.js) · [バンブー設置官報](https://www.legislation.wa.gov.au/legislation/prod/gazettestore.nsf/FileURL/gg1896_046.pdf/%24FILE/Gg1896_046.pdf?OpenElement=#page=9) · [ヌラジン設置官報](https://www.legislation.wa.gov.au/legislation/prod/gazettestore.nsf/FileURL/gg1898_039.pdf/%24FILE/Gg1898_039.pdf?OpenElement=#page=27)

官報の南境は南回帰線と記されている。地図では、1898年12月31日の平均黄道傾斜角を南緯に換算し、南緯23度27分08.71秒で近似した。IAU 2006の平均黄道傾斜角は角秒で `84381.406 − 46.836769T − 0.0001831T² + 0.00200340T³ − 0.000000576T⁴ − 0.0000000434T⁵`。`T` はJ2000.0からのユリウス世紀数で、原図の日付には `(2414654.5 − 2451545.0) / 36525` を使う。原図の赤い区境と南回帰線の黒破線には観測点で約1.1〜3.4 kmの差がある。 [米国海軍天文台 Circular 179、式5.12](https://aa.usno.navy.mil/downloads/Circular_179.pdf#page=58)
