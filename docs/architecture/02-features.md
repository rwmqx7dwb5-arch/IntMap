# IntMap — 現状仕様書 §2 主要機能一覧 (Features)

> **現状仕様書の §2。** 案内図は [`Architecture.md`](../../Architecture.md)（§ → ファイルの表）。**節番号は案内図と共有している**
> ——他の文書・コード・テストが書く「`Architecture.md` §2.x」は、このファイル（と案内図の表が同じ行に挙げる文書）の見出しを指す。
> 今どうなっているかだけを書く。変更履歴・ラウンド番号・PR 番号は書かない（`npm run check:docs` の `arch-rounds` がこのファイルも読む）。

## 2. 主要機能一覧 (Features)

**「何ができるか」の一覧は [`PRODUCT.md`](../../PRODUCT.md) が正本**（§3 主要機能。目的・対象・優先順位・非目標と同じ場所）。このファイルが答えるのは
**それがどう組み上がっているか**で、内訳は §2.1（制御カーネル）・§4（ニュース）・§5（AI）・§6（Supabase）・§7（地図とレイヤーの契約）・§8（UI）・§9（モバイル）・
§10（多言語）と、[`docs/MAP-LAYERS.md`](../MAP-LAYERS.md)（レイヤー実装の詳細）・[`docs/FILES.md`](../FILES.md)（ファイル台帳）にある。

### 2.1 制御カーネル (The control kernel)

**「何ができるか」の一覧は 1 つしかない。** `js/atlas-capabilities.js` の登録表がそれで、UI のボタンも Atlas の自然文も、テストも監査も、同じ能力 ID を名指す。

Atlas の起動と回答の復元は、メイン地図の描画を待たない。WebGL が使えない場合や
コンテキスト喪失中も、通常の Atlas パネルで質問でき、回答・出典・保存済みの仕事や成果を読める。
GeoEngine はコンテキストの可用性とスタイルの準備を区別する。Atlas は描画やカメラだけを成果とする操作で
描画できない状態を返し、表などを返す操作では得られたデータを残す。コンテキスト復帰時はパネルの地図コントロールが
状態を読み直す。描画器が新しいビューを必要とする場合は、Atlas パネルの「ページを再読み込み」から再起動できる。
復元時の描画の待機は、回答本文・添付・出典・成果の復元から独立している。

複数の成果物を扱う計画は `requirements` で対象ごとの ID を記録し、`target` でその対象を満たす操作を結び付ける。
各対象の状態と操作・成果物の受領証は独立検証にも渡る。計画の再利用は `scope`・`stepScopes` に記録した対象・期間・入力版で照合する。
不足が確認された後に検証できなくなった場合は、直近に確認した不足を保持する。出力を求める差し戻しは、次の操作記録が進んだときに同じ不足を再判定する。
描画した地物は ID ごとに対象・作成者・ターン・採用した出典と版・加工を記録できる。計測線や表示された線の両端と範囲も地図の状態から読める。
地図の評価では、同じ地物 ID が名前・形状・出典・作成者の条件を満たすかを照合する。
地図を求めたかは、受付時と終了時の要件台帳から読む。受付時の計測は終了を待たずに保存し、画面を観測できずに終わった依頼も地図依頼の集計に入る。
表が表示された時刻と、地図要件を満たしたかは別の観測値を持つ。

`find_capability` は、検索器の同率を含む順位、モデルに提示した位置、意味検索の状態と理由を返す。
地物の編集を探すときは、存在する地物の ID・種類・編集可能な属性が検索の手掛かりになる。
地物を参照しない検索には、その地物による順位の補正は入らない。

**能力ひとつにつき、書く場所はひとつ。** 能力は **`js/atlas-cap-<名前空間>.js` の 1 項目**（名前空間は能力 ID の先頭。`view.flyTo` は `js/atlas-cap-view.js`）で、
1 項目が宣言・説明文・方針・実行のすべてを持つ（持てる欄は `js/atlas-caps.js` の `ENTRY_KEYS`、綴り違いの欄は読み込み時に名指しで拒む）:

```js
{ row:    ['view.flyTo', 'flyTo', '', 'view', 'camera', 'camera', 'camera,map', 'session', 'none', 'place', ''],
  doc:    [{ in: 'navigation-view', at: 10, text: '{"type":"flyTo","place":str} — just give the place name; …' }],
  goal:   function (a, raw, h) { … },          // カメラの事後条件（任意）
  schema: () => ({ type: 'object', properties: { place: str(), … }, anyOf: [ … ] }),
  async run(a, dctx, K) { const R = K.R, geocode = K.geocode, …; …本体… } }
```

- **`row`** — 登録表の 1 行（列の意味は `js/atlas-capabilities.js` の「THE TABLE」）: ID・列 1 の綴り（dispatch が引く名前）・別名・分類・**観測器**（列 4）・
  副作用（列 5＝競合キー）・生成物・危険度・確認・必要な対象・遅延モジュール・外部内容。
- **`doc`** — planner が読む説明文の、この能力の断片。`{ in: <チャンク>, at: <位置>, text }` をチャンクごとに 1 つ。`text` は文字列か実行時の値を読む
  `(c) => …`。`{ in: <チャンク> }` だけならそのチャンクの見出しが説明している能力。
- **`phrases`**（任意） — 読者がこの行為を呼ぶ言葉のうち製品が持っているもの（`view.locate` は `js/atlas-geo-resolve.js` の「現在地」表）。行の綴りと同じに採点する。
- **`policy`**（任意） — planner の方針: `withdrawn`（撤去と証拠のコード）・`ruleDocumented`・`fallback`・`forbidden`・`equivalents`・`answer`（結果が話題の答えになる族）。
  意味は `js/atlas-caps.js` の `POLICY_KEYS`。
- **`goal`**（任意） — カメラの事後条件。自分の引数 `(a, raw, h)` だけを読む。
- **`chips`**（任意） — 完了した run が切り替える地図のチップの種類。
- **`catalogueSilent`**（任意） — 監査 ㉓ の台帳（説明文がまだ自分の主題を en と jp で述べていない）。値は測った日で、台帳は 2026-09-18 で閉じている（減らす方向だけ）。
- **`schema`** — 引数の schema。`js/atlas-caps.js` の組み立て関数で書き、呼ぶたびに新しいオブジェクトを返す。
- **`run(a, dctx, K)`** — dispatch が走らせるもの。`K` は Atlas カーネル（`js/atlas-console.js` の閉包）からこの run が読む名前だけを渡す依存オブジェクトで、先頭の
  `const R = K.R, …` が依存の一覧になる。カーネルの `let`（`_pois`・`_hlGen` など）は `K._pois` として読み書きする（getter/setter）。`window` には何も足さない。

**ほかは項目から導出する**（`js/atlas-caps.js`）:

- **dispatch** — `switch` は無い。`CAP_RUN[CAPS.dispatchName(a.type)]` の 1 回の参照で、`CAP_RUN` は `capabilityRunners(CAPABILITY_MODULES)`（列 1 の綴り → run、
  プロトタイプ無し）。別名は `dispatchName` / `ofSpelling` で同じ run に届く（大文字小文字は区別する）。どの行も持たない綴りは `unknownAction`。`a.type` は書き換えない。
  dispatch は `async` ではなく run の promise をそのまま返す。会話状態を更新する `updateWctx` も同じ解決器を通る。
- **登録表** — `js/atlas-capabilities.js` の `GENERATED ROWS` の印の間（行だけ）。起動時に要るので、`node scripts/atlas-caps.mjs --write` が行だけを写す。既存の ID は
  順を保ち、新しい ID は末尾に付く。
- **名前空間の一覧** — `js/atlas-caps-modules.js`（同じコマンドが `atlas-cap-*.js` を発見して書く。読むのは遅延チャンクの `js/atlas-console.js` と `js/atlas-schemas.js`）。
- **schema の表** — `js/atlas-schemas.js` の `capabilitySchemas()`。
- **観測器の選択** — 行の列 4。能力に固有の事後条件は `goal`。
- **説明文（カタログ）** — `js/atlas-catalog-text.js` はチャンクの順と見出しだけを持ち、ブロック＝見出し＋そのチャンクを名指す `doc` 断片を `at` の順に並べたもの
  （`catalogueBlocks()`）。組み立て結果は分割前の本文とバイト単位で同じ（`docBlocks()` が証拠を帰属させる継ぎ目と同じ）。
- **planner の方針とカメラの事後条件** — `policy` と `goal` を生成器が `GENERATED POLICY`・`GENERATED CAMERA GOALS` の間へ写す（`goal` が引数以外の名前を読めば拒む）。
- **監査の台帳** — `catalogueSilent` を `scripts/atlas-capability-audit.mjs` が読み、撤去の例外は `scripts/atlas-catalog.mjs` が `policy.withdrawn` から読む。

**能力を 1 つ足す手順**: ① `js/atlas-cap-<名前空間>.js` に項目を 1 つ足す（説明文はその項目の `doc`。新しいブロックを立てるときだけ `js/atlas-catalog-text.js` の
`CATALOGUE_CHUNKS` に 1 行。カーネルの名前で `K` に無いものが要るときだけ `js/atlas-console.js` の `capDeps()` に getter を 1 行）。② `node scripts/atlas-caps.mjs --write`
（忘れると `check:capabilities` が落ちる）。書かない能力は planner に存在しない（`check:catalog`）。**それ以外の場所に能力の表を手で書かない**
（`tests/atlas-capability-single-source-checks.test.mjs` ⑤）。`tests/atlas-capability-modules-checks.test.mjs` ④ が作業ツリーの外の写しにファイルを足して確かめ、
項目の不備（名前空間違い・綴りの重複・run 無し・列数違い）は読み込み時に名指しで拒む。

- **地図チップ** — `OVL_OF` は各項目の `chips` から `js/atlas-console.js` が導出する。チップが切り替えるレイヤーは `_ovlIds(kind)`: kind が効果キー（`map.isochrone`・
  `map.route`・`map.radiation`・`map.los`・`map.shakemap`・`map.outbreaks`・`panel.compare`・`map.poi`・`map.elevation`・`map.factions`・`map.fly`・`map.ballistic`・
  `map.compose`）ならその効果キーで `render.claim` されたソースを読むレイヤー（claim は `js/routing.js`・`js/sims.js`・`js/stats-compare.js`・`js/viewshed.js`・
  `js/shakemap.js`・`js/outbreaks.js`・`js/map-tools.js` の到達圏・`js/atlas-map-compose.js`・Atlas 自身の描画が層を作る関数の頭で行う）。`_OVL` に手で残るのは、
  共有ソース `nlq-src` を feature-state で塗るもの（強調・コロプレス・線）、`js/map-tools.js` の輪郭、`js/app-body.js` のピン、ストリートビューの行、
  `js/routing-ops.js` の 2 解析（`map.route` の claim に足される）。孤立化（`iso-src`・`iso-edge-src`、効果キー `map.isolate`）と取り込みレイヤー（`js/map-ui.js` の `ugj-N`、
  効果キー `map.object`。`geo.shadeAreas` と GIS の結果もここを通る）は claim する。回答の受領証はソース id で持つ（`__atlDrewSurf`）ので、同じ kind でも
  チップはその回答のターンが描いた面だけを切り替え、別の面を描いた後の回答は前の回答から所有を奪わない。
- **チップの受領証と切り替え** — run の前後で `render.drawn()` の各ソースの **内容の版 `rev`**（レンダラが持つデータオブジェクトの同一性）と件数を比べ、変わったソースの
  持ち主の kind をその回答の受領証にする（隠れていたソースへの描き込みも数え、表示に戻す）。切り替えは申告されたソースなら `render.showSurface(id,on)`——claim に
  `show(on)` を添えた描き手（自分で可視性を持ち直すもの: 孤立化）はその扉を、無ければ読むレイヤーの可視性を変える。Objects の表示切替も同じ扉。前の回答の描画を
  クローンへ退避するのは、この run の開始時にその回答の内容（`revs`）がまだ表示されていたときだけ。
- **回答内の切り替え（tabs / steps）** — `ui.inlineControls`・`ui.compose` の結果 `meta.drawn` は**実際に描いたコントロール**の `{id, kind, options}` で、`id` は
  markup の `data-ctl-id`。押すと各呼び出しはカーネル（`EXEC.execute`、source `ui`）を通り、能力の観測器の判定で成否を決める（`unobserved` は失敗ではない）。
  戻り先は押した操作の順番が来たときの確定状態（`data-confirmed`）で、戻せたら表示・記録・地図を同じ値で確定する。評価（`scripts/atlas-eval.mjs` `PAGE.press`）は
  `drawn` の id を押して各状態の地図を読み、`interactive` は押して地図が変わった切り替えにだけ付く（`scripts/atlas-eval/initiative.mjs`）。
- **回答の族** — `js/atlas-turn-results.js` の `ANSWER_TYPES` は登録表の `isAnswer` から綴りを導出する（登録表は依存として注入され、無ければ公開しない複製
  `makeAtlasCapabilities({}, { publish: false })`）。
- **system prompt の順序** — `SYS()` は persona → 中核指示 → 返答形式 → 能力の索引 → 道具 → **最後に返答言語の 1 行**（その前はどの言語でも同じバイト列）。

| 部品 | ファイル | 何の正本か |
|---|---|---|
| Capability Registry | `js/atlas-capabilities.js`（行は `js/atlas-cap-*.js` の項目の写し＝`GENERATED ROWS`） | **297 能力**。ID・別名（**444 綴り**＝ID＋別名の重複を除いた実測。照合は camelCase を語に割ってから）・分類・副作用（`writes`＝競合キー）・生成物・危険度・確認要否・必要な対象・遅延モジュール・観測器・検証器 |
| 能力の索引 | `js/atlas-capabilities.js` の `index()` | 毎ターン system prompt に載る ID だけの一覧（カテゴリ別・撤去済みは除く）。レジストリから導出 |
| 能力の説明文 | 各項目の `doc` ＋ `js/atlas-catalog-text.js` | 60 ブロック。`find_capability` が要求されたときだけ返す |
| 能力の項目 | `js/atlas-cap-<名前空間>.js`（19 本）・`js/atlas-caps.js` | 能力ひとつに項目ひとつ。dispatch・登録表・方針の表・カタログ・schema の表・監査の台帳はここから導出 |
| 引数の schema | `js/atlas-schemas.js` | 全能力ぶんの引数定義。型・列挙・範囲と、`required` / `anyOf`（「地点 か 緯度経度」） |
| 実行 | `js/atlas-executor.js` | `IntMapOS.execute()` の 11 段 |
| 結果の形 | `js/atlas-results.js` | 全操作が返す 1 つの構造 |
| 状態 | `js/atlas-state.js` | 18 セクションの合成スナップショットとターン台帳。開いた台帳は閉じる（`endTurn` が返答・停止理由・モデル呼び出し回数を書き戻し、取り消しと例外もそれぞれの状態で閉じる。呼び出し元は `js/atlas-console.js` の 1 か所） |
| ターンの進行 | `js/atlas-agent.js` | **Atlas が主体のループ**。1 手ごとに「最終回答」か「tool 呼び出し」を選ぶ。ループが見るのはツール名の実在・引数の型・必須引数だけ（**回数の上限は無い**——止め方は次の行）。読者への質問が成功した時点でターンは終わる（`stopped:'awaiting_user'`。同じ返信の後続の呼びは `turn_ended` で差し戻す）。旗は道具（と結果）に立つ。**同じ呼び出しを 1 ターンで 2 回したら答えは 1 回**——`js/atlas-turn-results.js` の `callKey(name, args)` で同一性を見て成功した先の結果を返し「今このターンで自分が出した答え」と添える。結果が名乗る `meta.resultKey`（線・面は形状から、向きを問わない）が同じなら 2 回目以降は「もう済んでいる、地図には 1 つだけ」と名指す（呼び出し自体は実行する。作品の改訂は後継）。上限ではない。失敗した結果は覚えないが同じ呼びの拒否は覚える。`unobserved` は済んだものとして覚える（`partial` は再実行できる） |
| ターンの止まり方 | `js/atlas-agent.js` ＋ `js/proxy-fetch.js` ＋ `js/fetch-deadline.js` | **固定の回数・時計では止めない**（手数・道具の回数・1 返信の呼び出し数・差し戻し回数・ターンの時計はどれも既定で無し。呼び出し元が `opts.limits` で渡したときだけ効く）。止まるのは事実があるとき: Atlas が答えた・利用者に訊いた・停止ボタン／**進展なし**（答え済みの同じ呼び出しが 2 手続く `repeated_calls`・却下だけの手が 3 手続く `malformed_limit`・同じ返答が同じ矛盾で戻る差し戻し）／**費用**（サーバが次の呼び出しを費用で断った `budget`——1 依頼の柵と 1 アカウント 1 日の柵、数の正本は `supabase/functions/ai-proxy/config.ts` と `supabase/functions/_shared/plans.js`）。止まったターンに回答を無理に書かせない——途中の文（`interim`）と結果を残し、理由を 1 行で述べて「続ける」を出す。1 ツール呼び出しは `toolTimeoutMs` で見切り `tool_timeout` として伝える（ターンは続く） |
| 外部証拠の取得 | `js/proxy-fetch.js`（唯一の梯子） | 自前の Edge Function だけを段にし（第三者の公開 relay は使わない）、複数あれば競争させる。`opts.note` を渡した呼び手には `reason`（`ok` / `refused` / `aborted` / `no-budget`）と `via` を返す。計器は `scripts/probe-relay-ladder.mjs`（[`docs/MONITORING.md`](../MONITORING.md)）。締切は本文を読み終わるまで掛かる。呼び出し側は `budgetMs` で梯子全体の上限を、`signal` で停止を渡す |
| 締切つきの単発取得 | `js/fetch-deadline.js` | `jsonWithin(url, ms, init, opts)` と `readWithin`。呼び出し側の signal は連結する。`opts.idle` は本文の塊ごとに時計を掛け直す（無音を測る）。`opts.bytes` は `bytes`（ArrayBuffer）で返す。時計はホストの沈黙を数え、ページ自身の凍結を数えない（最大 250 ms の歩の鎖）。秒数は `js/proxy-fetch.js` の `clockFor(url, via)`。例外の `reason` は `timeout`／`aborted`／`network`／`http`（`status`）／`parse`。期限切れは拒否ではない——判定は `isUnobserved(err)`、方針は `untilObserved(read, opts)`（観測されなかった失敗だけを時計を 2 倍にして最大 8 倍・`UNOBSERVED_RETRIES`＝3 まで、待ちは `js/runtime.js` の `afterTick`）。地図の行は `js/data-layers.js` の `rowUntilObserved`（箱は ON のまま・`aria-busy`・`data-im-unobserved`）。classic script のファイル（`js/countries-ui.js`・`js/routing-ops.js`）には `window.IntMapFetchWithin`（`jsonWithin`・`readWithin`・`clockFor`）で渡す |
| 同梱データの扉 | `js/data-door.js`（`loadData(url, {as, cache})`。classic script は `window.IntMapDataDoor.load`） | `data/` の同梱ファイルを読む唯一の経路。鍵は解決後の URL と形（`json`／`text`／`arrayBuffer`）で、取得中の呼び手は同じ Promise を受け取る。値は WeakRef で持ち、失敗は保持しない。gzip は先頭 2 バイトで判定し Blob Worker で展開・parse（Worker が無ければ同じ関数 `inflate` をページで）。非圧縮の JSON はページで parse（0.62 MB 以下は長いタスクを生まない。表と失効条件はファイル冒頭）。例外の `reason` は `timeout`／`network`／`http`／`parse`／`unsupported`／`worker`。値は共有される。`tests/data-one-door-checks.test.mjs` が直接取得を発見して拒む（例外 `NOT_YET` はいま空） |
| 歴史記録の扉 | `js/hist-bundles.js`（`window.IntMapHistBundles.open({file, global, gaps})`） | リングプールした歴史記録をタイル（`data/hvt/`）から要るチャンクだけ `Range` で取り、Worker で保持し、問い（`at`／`during`／`snap`／`edges`）の答えとその瞬間の行と環だけを返す（§7.4） |
| 気象の共有クライアント | `js/wx-source.js`（`window.IntMapWx.guardedJSON` と `metNo`） | Open-Meteo と MET Norway の取得は `readWithin` に `clockFor(url)` で載る。同じ URL の呼び手は 1 本の取得を共有し、終わった瞬間か待つ者が居なくなった瞬間に共有表から消える。`opts.signal` はその呼び手の待ちだけを終わらせる。理由は `opts.note`（`ok`／`timeout`／`network`／`http`／`parse`／`refused`＝2xx の本文が `error: true`／`aborted`、`status`、`cached`）。Atlas の `_fetchJSON`（`js/atlas-deadlines.js`）がターンの signal と note を渡す |
| レイヤーの取得の共有 | `js/data-layers.js` の `layerReads` | 行の取得関数（`subcables` ＝ `fetchSubcables`、`radarIndex` ＝ `rvFetch`）を export し、`js/layer-previews.js` のサムネイルがそれを呼ぶ |
| 期限の無い `fetch()` の門 | `scripts/fetch-deadlines.mjs`（`check:static` の `fetch-deadline` 規則） | `js/`・`src/` の `signal` を持たない `fetch(` を構文木から探し、1 件でもあれば赤（台帳は無い）。除外は理由の文を持つ `EXEMPT` の行だけ |
| Overpass への 1 つの入口 | `js/overpass.js` | `overpassQuery(query, opts)`（`window.IntMapOverpass`）。ミラーの一覧はこのファイルだけ。予算は `[timeout:N]` ＋ 5 秒（下げられるが上げられない）。応答の無いミラーは持ち分を過ぎたら次を並走、504・429・JSON でない本文・`remark` の runtime error は即座に次へ。全部だめなら `OverpassUnavailable`（`attempts`）。空の `elements` は正常な答え。Atlas は各ミラーの試行を依頼の台帳に記録し、全系統で観測した失敗を操作結果として受け取る。同一ターン・同条件の再試行ではその観測を返す |
| 証拠集めの予算 | `js/atlas-deadlines.js` | Atlas の 1 取得 14 秒／gather 全体 32 秒／GDELT の梯子 20 秒。`settleWithin(jobs, ms)` はまだ飛んでいる件数を返し、読み手に見える「取得不可」の1行になる |
| 道具の面 | `js/atlas-toolsurface.js` | そのターンに渡す**中核 11 ツール**（`my_location`・`look_at_map`・`compose_map`・`set_time` を含む。地図の 3 つの軸——`map_view`・`set_layer`・`set_time`——が揃う）＋`find_capability`（レジストリの全 297 を検索、撤去済み 3 を除く **294** から、打ち切り無し）／`run_capability`＝計 13 本（`query_data`＝`data.query` を含む）。`ask_user` は `endsTurn`（旗は結果にも載る）。結果に `changedMap` を刻むのはその能力が `map` を生成し観測器が completed と言ったときだけ。監査に削られた回答は `status:'degraded'` と削除件数 |
| 回答の下の場所カード | `js/atlas-entity-cards.js` | **1 場所＝1 枚**。地点・実形状・塗りを 1 枚に集め、同じ実体（Wikidata の Q・OSM の要素・行政区分の stableId・国コード）を持つ項目は 1 枚に合わせる——**綴りでは結ばない**。名前は出典のラベル（`name:<BCP-47>`、国は国境データの `NAME_XX`）を読者の言語で、無ければ出典の名前、無ければ Atlas の語。日付つきの地図では現代の記録で名前を付けない。2 行（名前／役割）＋図形ごとの切り替え＋カードの切り替え。切り替えは描き手の状態（compose の `styleOv.hidden`、highlight の `_hlHidden`・`p.hidden`）に持ち、再描画でも戻らない。地名は `js/atlas-geo-resolve.js` の `geocode`／`_nomExtent` が Nominatim の `osm_type/osm_id`・`extratags.wikidata`・`namedetails` を保ち、会話の台帳（`js/atlas-geo-ledger.js`）が `ref`・`qid`・`names` を持ち越す |
| 地図説明の合成 | `js/atlas-map-compose.js` | **`map.compose`（`compose_map`）**——地点（番号順・役割つき）・関係（flow / route は矢印、influence / border は破線。**route は既定で海路エンジンの計算経路**——海上の経路が無い区間は描かずに `sea_path_failed`。他の型と `basis:"schematic"` は大円の弧）・塗り分け（その項目の実形状をこの層が描いたときはその形を塗る。形が無いときだけ highlight へ委譲し、委譲先が描いたもの＝`poly:`／`hl:` の id を前後の状態差で受け取る）・**項目の実形状**（`shape:"area"|"line"`。`js/atlas-shape-resolve.js` が highlight の梯子と川筋・Nominatim の線から取り、`real`＝上流の形／`derived`＝IntMap が作った形（破線・凡例に「近似」）。矩形・種類違い・同名多数・名指した国の外にしかない形は `shapesUnresolved` で拒み、点や関係線で代用しない。1 つでも取れなければ `partial`／`shape_unresolved`。状態の `atlas.shapes` に `area:real` 等で数える）・全体を収めるカメラ・同じ番号の凡例を 1 回で。地名は台帳 → ジオコーダの順に解決し（`era` があれば台帳の次に歴史都市名と Pleiades。`time.textMap` が使う）（国名付きで無ければ裸の名前で再試行）、役割ごと台帳へ戻す。解決できなかった地名は `unplaced` に名前で残る（理由は `not_found`／`timeout`・`not_attempted`／`over_item_limit`＝上限 24。回復可能な 3 つは Web 検証の 1 回の問い合わせへ）。同じターンの 2 回目は同じ地図の次の版（`meta.artifact`。返信には最新版だけ。版は地図全体を言い直す）。一部だけは `exec.status:'partial'` と `meta.partial`、専用の観測器が「頼まれた数」対「載っている数」で判定する。描画元は `atl-compose-src`。`linkProse()` が回答文の最初の言及に番号バッジを付け hover で双方向に光る |
| 衛星のカタログ | `js/satellites-live.js` | CelesTrak の 9 カタログ。1 機を名指されたときはその機を持つ最も小さいカタログを選ぶ（`narrow`。小さい順に訊き、いま選ばれているカタログの宣言サイズを超えない範囲で）。返答がカタログの名前と機数を述べる |
| 数字の図の合成 | `js/atlas-chart.js` | **`chart.compose`（`chart`）**——line / bar / scatter / timeline を HTML 文字列で返す。出所（`source`）の無いグラフは拒む。線と散布は実点 3・棒は名前つき 2・年表は日付つき 2 件を下回ると拒んで理由を返す（`js/widget-render.js` と同じ数）。数でない値は落として件数を caption に書く。目盛りは 1/2/2.5/5×10^k の nice-number（`js/` で唯一の目盛り生成器）、整形は `Intl`、色は `--chart-cat-1..10`。描いた要素に `data-mark` を刻み観測器は実際に入った数を数える。遅延ロード（`atlasChart`） |
| 宣言的なビュー | `js/atlas-ui-spec.js`・`js/atlas-cap-ui.js` | **`ui.compose`（`dashboard`）**——Atlas が JSON で書いたビュー（題と、`metrics`／`table`／`chart`／`controls`／`places`／`text` のブロック最大 12）を IntMap の部品だけで返答の中に描く。任意の HTML・JS は実行しない。仕様は描く前に全体を検査し、未知の種類・未知の欄・上限超え・URL・HTML を**全部まとめて経路と理由つきで**拒む（`invalid_view`）。`metrics` と `table` は `source` 必須。`chart` は `chart.compose`、`controls` は `ui.inlineControls` と同じ描画器を通り、どれかの部品が拒めばビュー全体を描かずに理由を返す。`places` のボタンは押されると `flyTo` を Atlas のスレッドで実行する（呼び出しはボタンの属性から組み立て、マークアップを読み込まない）。調査ノートが表示されている版では、綴じたターンの詳細に記録した仕様からもう一度描く（§2.1d） |
| 操作できるボードと本体の連動 | `js/board.js`・`js/board-link.js`・`js/board-state.js`・`js/board-spec.js`・`js/board-edit.js` | 回答内の小さな UI と分析ボードは**同じ宣言**: `ui.compose` の `board` ブロックは `board.compose` と同じ宣言を `board-spec.js` の同じ門で検査し、返答には開くカード（仕様は `IntMapBoard.stage` に預け、マークアップには鍵だけ）を描く。ボードは 1 つの状態（選択・フィルタ・パラメータ・時間窓）を全要素が読む。地図 widget の `link` は IntMap 本体の地図へ行を描き（`bd-<id>` の源）、選択を強調し、本体の地図の図形クリックを選択に戻す。`time` widget（`data.timeField`）は `IntMapTime` と双方向（時計が動けば表示行が追従、widget が動かせば時計が動く）。`param` は `IntMapGisProject.setParams` の依存先だけを再計算する。デスクトップは複数ボードを同時に開けて動かせ、640px 以下は 1 枚のシートで節を畳んで段階的に開く。年を持たない行は時間窓の外に数える。`metrics` widget は表示中（選択があれば選択中）の行から見出しの数字を計算し、`objects` widget はセッションが出した実世界のオブジェクト（`data.worldObjects`、`js/atlas-cap-board.js` が行に変換する）を種別ごとに並べて本体の地図と連動させる。長い仕事の途中成果は `IntMapBoard.feed` が行として足す。URL・タグの拒否規則は `js/ui-text-rules.js` の 1 か所を `ui.compose` と `board.compose` が共有する。 **表はその場で編集できる**: 値・列の追加/改名/削除・元に戻す/やり直す（書き込みは `IntMapData` の編集 API。GIS 処理の結果の表は作り方と食い違うので名前つきで拒否）。「Atlas で再分析」が**開いた時点との差分**を Atlas に渡し、Atlas も `board.edit` / `board.delta` で同じ編集・同じ差分を扱う。保存済み一覧から開き直せる（改名の履歴と差分の基準も保存） |
| 回答が描かれた視点 | `js/atlas-answer-view.js` | 回答が地図を描いたときの視点（カメラと時計）を `IntMapAtlasState.snapshot({only:[camera,time,activeLayers]})` で撮り、返答バブルの `__ovlSnap` の隣に置く。カメラ・時計・基図・投影は正確に戻し、レイヤーは点けるだけで消さない（`extraLayers` で報告）。できなかったことは `skipped`。ボタンは `.atl-msgt`（バブルの兄弟）に置く |
| 起きた地震の地震動 | `js/shakemap.js` | **`map.shakemap`**——USGS の ShakeMap から等値線（`cont_<指標>.json`）と低解像度の格子（`coverage_<指標>_low_res.covjson`）だけを取る（`grid.xml` は使わない）。指標の一覧・表示名・色・刻み・面を塗ってよいか（`preferredPalette`）は製品が持つ。等値線は `pctg`／`cms`、格子は `ln(g)`／`ln(cm/s)` で、covjson が宣言した記号に従い知らない記号は拒む。画像は Mercator へ再標本化する。`action:"exposure"` は震度の格子を地名辞典の各都市で標本化する（人口ラスタではないと必ず述べる）。描画元 `shk-cont-src`、`state().painted` が「線だけ」と「面もある」を区別する |
| **Atlas の目** | `js/atlas-view-capture.js` | **`view.inspect`（`look_at_map`）**——読者が見ている画面を撮り、次のモデル呼び出しに画像として添付する。`include:"screen"`（既定。地図＋凡例・スケール・マーカー・ニュース帯・時間バー、操作系は隠す）と `include:"map"`（レンダラのフレームだけ）。撮る処理は screenshot ボタンと同一。画素は transcript に載せず、台帳が持ち transcript には bbox・中心・zoom・bearing・pitch・base・投影・ON のレイヤー・Chronos 時刻だけ。1 呼び出しに直近 3 枚（ai-proxy の `MAX_IMAGES`＝4）で、落とした枚数は明示する。読者にも縮小版を見せる |
| Atlas の目の裏づけ | `js/atlas-view-ground.js` | 画像と一緒に ①レンダラが実際に描いたラベル（中心に近い順）と ②フレームに重なる OSM の名前付き地物（Overpass。`cover`・`inView`）を渡す。タグ許可表を持たず判断は Atlas に返す。見つからなかったことは文で書く。座標の桁数は添付した絵の 1 画素より細かく Atlas がモデルに送る画像では、描画フレームから読む時点で送信サイズに縮め、同じ画面の矩形と縮尺で表示を重ねる。共有用の画像は画面の密度で撮る。 |
| Atlas の地点・経路表示 | `js/atlas-map-compose.js`・`js/render-witness.js` | 地点と経路が占める経度を円周上で扱い、日付変更線をまたぐ配置にも画角を合わせる。カメラが止まった後、依頼された地物 ID ごとに、表示を確認できたものと、パネルに覆われたもの、画面外、確認不能を報告する。 |
| 長い作業の作業記憶 | `js/atlas-working-memory.js` | 会話要約とは別に、①目標（計画の手順つき）②決定済み条件 ③完成した作業（capability・引数・状態・結果の ref）④保存した数値（値＋原本の ref/path、保管した本文に照らして検証）⑤出典 ⑥未解決を**構造として**持つ。本文の上限を超えた元結果はタブの暗号化復元ストアに退避し、要約と索引はメモリに残る。`read_result` は前のターンの ref・`path`・`memory` に答え、退避分の本文・文字列・単位を元の版から必要時に読む。失われた旧本文や読取に失敗した本文は、その状態を示す。ブロックはターンに 1 回だけ作って履歴とは別枠で入力へ入れる（履歴が落ちても残る・予算を超える分は件数と読み出し口を名指す）。同じタブの再読込では sessionStorage の索引と暗号化した元結果を引き継ぐ。 |
| 早く終わったターンが残すもの | `js/atlas-turn-continuity.js` | ①訊いた質問を会話の記録へ 1 行として残す（選択肢付き。`did:` の一覧には入れない）。②中止の印は「考え中の点」だけを置き換える |
| 返信に載せる結果 | `js/atlas-turn-results.js` | ①回答の族は主題ごとに最良を1つ ②同じ操作の繰り返しは最後のもの（同一性は action の型と引数、または `meta.resultKey`。経路は解決済みの端点と mode）③`callKey(name,args)`（実行前に `js/atlas-agent.js` が引く）。Atlas の呼び出し回数は制限しない |
| 返信の描画 | `js/atlas-reply.js` | 返答テキスト → HTML。安全な markdown・コード／数式（KaTeX）・GFM 表・出典カード。見出しの無い長い段落は約2文ごとに区切り、繰り返された文と段落は落とす。文分割は URL・markdown リンク・メールアドレス・小数を切らない（散文でありえない範囲を分割の前に取り除いて後で戻す） |
| 返信の組版 | `js/atlas-markdown.js` ＋ `js/atlas-styles.js` | 行 → ブロック木 → semantic DOM → CSS。`<p>` / `<h1>`〜`<h6>` / `<ul>` / `<ol>` / `<li>` / `<blockquote>` / `<hr>`。余白は CSS の margin collapsing に任せる。入れ子リスト・番号付きリスト（`1.` / `①` の値を保つ）・項目内の複数段落やコード・複数行の引用・水平線・エスケープ（`\*`）。見出しは色を持たず、本文の `**太字**` は `<b>` で描く |
| コードブロックの色 | `js/atlas-highlight.js` | 外部ライブラリなしの 8 文法（js/ts・python・json・html/xml・css・sql・bash・yaml）＋未知の言語は comment / string / number だけ、言語名が無ければ着色しない。出力は必ず esc 済み。配色は light / dark（`HIGHLIGHT_CSS`）。`Wrap` は読み手ごと・ブロックごとの切り替え |
| 中核指示 | `js/atlas-policy.js` | 1 段落の中核指示＋座標ラベルの意味＋ターンの終わり方 |
| この会話が解決した場所 | `js/atlas-geo-ledger.js` | 解決した地点を種別・国コード・正規名・`stableId`・座標・回答の中での役割としてターンを越えて保持する台帳。`resolve(name)` は再ジオコードの前に引かれ、`contextLines()` が次のターンへ識別子として渡る（`[RESOLVED PLACES]`）。質問ごとの時間窓（`setWindow`）。地点の形と provenance は `js/atlas-geo-object.js`。何も決めない |
| 第 1 レベル行政境界 | `js/atlas-admin1.js` | `data/admin1-world.json.gz`（4,515 ユニット／247 か国）をセッション 1 回読み、`name` / `name_local` / `iso_3166_2` / `code_hasc` で引く。`hlTarget()` は `resolveHlTarget` のネットワークより前の段（当たらなければ null）。同名の決め手は問い合わせ側の行政区分語（あれば面積の大きい方）。同点が複数なら答えない。`coveredBy(geo, opts)` が円または環に対して本物の輪郭との交差で第一級行政区分を列挙する（`data.coverage`）。`circlePolygon` は経度の度を緯度で割る。`intersectsGeo` は両方向の頂点包含と辺の交差。bbox のふるいは環から導いた bbox だけで落とす。上限（既定 200）を超えたら `truncated`。`error:"index_unavailable"` と空の `units` は別の答え |
| Nominatim の前の 1 つのキュー | `js/nominatim-gate.js` | 「1 秒 1 リクエスト」をアプリ全体で 1 つの counter として守る。`reserve({drop:true})`＝打鍵経路（埋まっていれば捨てる）、`nominatimSlot()`＝一括経路（並ぶ）。取得はしない。`window.IntMapNominatimGate` と ES import の両方から届く |
| 実世界オブジェクト | `js/atlas-world-objects.js` | 地震・出来事・記事・施設・都市・火山・企業・地点を `ref`（type:id）で名指せる 1 つの型へ。`research.object` が 1 件を、`research.related` が結び付いたものを理由（linked / near / concurrent）つきで返し、地点カードの「関連」が同じ索引・規則・描画を読む。同じ外部識別子（OSM・Wikidata 等）を述べた記録は 1 つの対象になり、型付きの辺は `rels`・`depth`・`at`（時点）でたどれる。永続の世界グラフ（Supabase `world_graph_*`・現在は LNG ターミナル→運営／所有企業→取扱量）も同じ索引へ読み込まれ、同じ能力で問える |
| 地点の 1 つの形 | `js/atlas-geo-object.js` | `GeoObject`＝ID・名前・緯度経度・種別・日時・出典・確度と provenance。`placed` / `pointLike` / `describesUserPoint` / `mergeKnown` |
| 分野横断の異常度 | `js/atlas-anomaly-score.js` | 種別ごとの固有スケール（Mw／カテゴリ／VAL／CAP 4段）＋影響人口・範囲・平常からの乖離・新しさ・確度・国際的重要性の7成分。順位の根拠を `why` に残し、各種別の上位だけを競わせる |
| 国の指標の集合 | `js/atlas-metrics.js` | 集合は 1 つ（`METRICS` ＋ `XMET`）で、名前の解決は各指標レコードが名乗るラベルで行う。色分け・rank・ratio・relate が同じ解決器に訊き、拒否（`unknownMetric`）は有効な鍵を全部名前と一緒に返す。一致は完全一致 → 一意な部分 → 語として含む（最長・一意）の 3 段で、語境界は元の文字列で見る。国の順位の母集団は `isRankableCountry` 1 つ |

**「地図に描かれているか」はレンダラに 1 つの問いとして訊く（`render.claim` / `render.drawn`）。** 描く側は作るソースを作る場所で申告（claim）する——キーは能力表の
列 5 の効果キー（`map.isochrone`・`map.factions`・`map.poi`…）で、任意で取り外し関数も添える。`render.drawn({owners|sources})` は両エンジンが共に実装する契約メンバー
だけで `drawn`／`empty`／`hidden`／`unlayered`／`absent`／`unknown` を答える。`observable:false`（レンダラが無い・style 未解析）は「見られなかった」で、各ソースは
`unknown`。観測器はソース id を書かない（`paintNow()` の `surfaces` は申告された全ソース、`compose`・`factions`・`isochrone` 観測器は効果キーで訊く。`sim` 観測器は何も
動かなかったとき効果キーのソースが描かれていれば `completed / already_there`）。**全能力に 1 つの規則**: 地図かカメラを書く能力の判定が `not_rendered` / `no_change` で、
レンダラが `observable:false` と答えるなら `unobserved / not_rendering` に置き換える。申告の置き場: `js/atlas-console.js`（多角形・線・施設マーカー・歴史年の
ハイライト、`js/atlas-sims.js` の飛行経路・爆風・標高・陣営塗り）、`js/map-tools.js`（到達圏）、`js/atlas-map-compose.js`、`js/shakemap.js`、`js/pandemic-atlas.js`。
`research.historicalMap` の `factions` 観測器と `routing.isochrone` の `isochrone` 観測器は呼び出し後に読み、同じものを描き直しても「描かれている」。`map.clear` の
`clear` 観測器は地図と開いているパネルの両方を見て、消すものが無ければ `completed / already_clear`。カメラも、既にその視界なら `completed / already_there`。
**地名の行き先は動かした側が宣言する**——`flyTo` はカメラへ渡した行き先を `meta.dest`（点、または `flyToBox` の箱）として返し、観測器は実際の視界と突き合わせる
（宣言の無い成功は `no_change`。方向語 `dir`/`toward` と `delta` は測れない）。**「動かなかった」と「動いたかを見られなかった」は別**——合成されていないページでは
カメラの検証器が `unobserved / not_rendering` を返し、読者には「IntMap を前面にして、もう一度お尋ねください」と出る。観測器は AFTER の標本の隣で `render.ticking()`
（`js/geo-engine.js` の `render.onNextFrame` が正本）を測り、その読みは `changed()` の対象に入れない。この問いは主張を弱めることしかできない。恒久方針は
[`.agents/rules/one-pass-or-a-reason.md`](../../.agents/rules/one-pass-or-a-reason.md)、門は `npm run check:atlasrepeat`。`camera` 観測器は AFTER の標本をカメラが到着して
から取る（`GE().isAnimating()` が偽で 100 ms 隔てた 2 標本が一致するまで・上限 `CAMERA_SETTLE_MS`＝2.5 s）。

依頼の成果物には識別子を持たせる。別の質問に答えても未納の成果物は残る。途中で止まった依頼は、取得済みの成果物と
地図に現存する対象を再利用して続行し、最終検証が残っていればその状態を表示する。タブは、操作結果が届くたびに依頼 ID・
費用照合に使う試行 ID・計画と未達項目・取得記録の版・ジョブ ID を復元記録に残す。続行時は保存済みの資料と操作結果を読める。
停止の理由は試行上限、日次枠、提供元の割当、全体の費用枠を区別する。調査値には値・単位・年・出典の版を結び付け、
本文で引用 ID を指定できる。
失敗した呼び出しは、能力が確認した対象・入力版・提供元の状態、または計画上の未達要件と観測済みの入力で照合する。
検索が応答して 0 件だった範囲と、提供元に接続できなかった範囲を区別する。未達要件と調べた提供元・地域・期間・版を照合し、同じ範囲の空振りや資料だけが増えた調査を次の判断に渡す。同じ障害だけに費やした額、他の作業にも使った額、対象を特定できない額は実行の台帳に分けて記録する。別の能力、新しい資料や版、観測した復旧は調査を進める条件になる。

永続ジョブでは、端末でしか得られない出力をサーバータスクの入力にする依存は計画段階で報告する。端末適用待ち、
明細の取得失敗、確定した費用、金額が確定しない呼び出し、期限切れの予約は個別に表示する。
保存上限を超える単一地物は、元の形状と地物 ID を保つ分割記録から組み直す。同じ実行で同一版を必要とする後続タスクは読み取りを共有する。

**Atlas の地図表示を確認する。** `render.drawn` はレンダラーに登録されたレイヤーの状態を返す。
`render.witness` は表示されたレイヤーの地物を画面全体から照会する。最終回答ではカメラ移動の終了を待ち、
レイヤーを出したフレームと消したフレームの画素を、投影した地物の近傍で比べる。地物を名指された場合は、その地物に
帰属する変化を観測できたものを件数に含める。確認済みの件数、画面外や非表示のレイヤー、
表示を確認できなかったレイヤーを記録する。描画範囲を安全に推定できない式や重なりには、対応するレンダラで採用 ID の地物だけを一時的に消したフレームを比べる。Cesium では画面の箱を疎に拾う照会の代わりに描画エンティティの ID から候補を取る。分類を指定した描画では分類ごとの地物数、画面内の型と名称、代表点の照会結果も返す。画像を取得するときは同じ描画フレームの時刻・カメラ・範囲・レイヤーを記録する。

**原図付きの分類図。** `map.drawDataset` は、データの分類列と分類 ID・名称・色の凡例を受け取る。
すべての区分を一つの描画グループに入れ、凡例、クリックで表示する名称、地物の値を同じ対応表から作る。
再構成した原図に分類と色が記録されていれば、その凡例を既定で使う。レイヤーの詳細から使用した原図の版、
欠落した区分、位置合わせの検証値、原図内の除外範囲と線分の補間数を確認できる。
位置合わせした原図の半透明画像も同じ描画入口で扱う。原図画像と抽出した地物はそれぞれの来歴を持つ。
画素と地物の処理方法は [GIS の原図の取り込み](../GIS-CORE.md#公開原図を-gis-の入力にする) を参照。

**`find_capability` の採点。** 別名（完全一致 100・部分 40）・id・category hint に加えて、要求の各語（Latin は 3 文字以上の語、CJK はブロックと共有する連続部分文字列の
窓と、`Intl.Segmenter` が連続の中に見つける 2 文字以上の語）がその能力のカタログ文にあれば上がる（1 語 6 点・天井 30）。Latin は隣り合う 2〜3 語の句も同じ規則で数える。
原図・分類済みデータ・駅と日時・過去の日付など、能力が受け取る資料と返す成果の呼び方を登録項目に置く。入力と成果を順に照合する語句には、間に地名や条件を含められる。
語の重みはそれを持つブロックの少なさで割る（`min(1, 2/df)`）。df はブロックを数える（カタログは 297 能力を 62 ブロックで説明する）。ブロック内の語は項目の開始から次の
項目の開始までの区間だけがその能力の証拠。カテゴリ hint は順序を決めない（hint しか当たっていない行は名指された行の下に置き、同じカテゴリで誰かが名指されたら降りる）。
5 ブロック以上が持つ語は数えない（`DOC_TERM_MAX_DF`＝4）。空振りの文は「持っている id で直接 `run_capability` を」と告げる。同点を綴りで決めない（`self` → 得点 →
証拠の数、それでも等しい行は同じ `rank` の宣言された同点）。

**意味検索を語彙検索と融合する（`searchFused`）。** `IntMapCapabilities.searchFused(q, opts)` は非同期の扉で、`search` と同じ形（`ranked` / `strong` / `confident`）に
何で決めたかを足して返し reject しない:
- 意味の半分は Edge Function **`atlas-embed`**（§6.2）が答える。問い合わせは毎回、鍵が届く埋め込みモデル（提供元のモデル一覧に訊いて選ぶ。本番は Gemini `gemini-embedding-001` を 1536 次元・正規化。OpenAI の鍵は埋め込みモデルに届かない）にし保存しない。能力側と問い合わせは必ず同じモデルで、表の `model` 列が鍵になる。能力側は各能力の
  説明（id・別名・その能力の区間・ブロックの見出し。6,000 字で切る）をカタログ全体の SHA-256 を鍵に `atlas_capability_vectors` へ 1 回だけ埋める（鍵はサーバが本文から
  計算し直す）。類似度は pgvector の `<=>` で全能力ぶん返す。未知のカタログは語彙で答えて `catalog_indexing` と述べている間に裏で 1 回だけ送られる。
- 候補にするのは頑健 z（中央値と MAD）が z\* = Φ⁻¹(1 − α/n)（α = 0.05・n は答えから数える。n = 144 で約 3.39）を超えたものだけ（正規近似は推定。結果が
  `semantic.threshold` と各行の `z` を持つ）。
- 融合は Reciprocal Rank Fusion（K = 60）。語彙側の順位は `self` → 証拠の数（category hint を含めない）。同点は類似度、次に語彙の鍵、それでも等しければ宣言された同点。
- 意味の半分が使えないとき（未ログイン・失敗・タイムアウト 8 秒・未知のカタログ）は `basis:'lexical'`・`semantic:{state:'unavailable', reason}`。引けて何も立たなければ
  `basis:'lexical+semantic'`・`candidates:0`。同期の `search` は `semantic:{state:'not_consulted'}`。`find_capability`（`js/atlas-toolsurface.js` の `find`）は
  `await CAPS.searchFused(...)` を返し、空振りの文を言い分ける。
- 手順書（`js/atlas-skills-data.js`）は en・jp の題名、要約、キーワードを同じカタログに載せる。
  英語のキーワードは単語境界で照合する。語彙が重ならない言語でも類似度が十分高ければ `skills` に出る。
  手順書は能力の順位には入らず、`find_capability` の `skill:<id>` で読む。

**反復の扱い**。障害は、対象・提供元・版・観測状態を含む道具の記録と、割り当てられた計画上の成果に結び付く。
対象を確認できない結果は、正規化済みの呼び出し単位で扱う。別の成果が進んでも未達の成果の障害は残る。
資料候補が増えたときは、その成果に対して観測された新しい事実を進捗に数える。版が固定された読み取りや再試行時刻の
ある障害は同条件の呼び出しに既知の結果を返す。条件の変更、期間の経過や復旧の観測があれば再実行できる。
同じ作業の再宣言は、目標・条件・作業位置・観測済み成果に変化がなければ実行数を増やさない。

**結果がモデルに運ぶもの。** `readReply` は parse できなかった生の `text` が `{` で始まり返答の schema の鍵（`turn`・`final_text`…）か廃止した封筒の鍵（`tool_calls`・
`arguments_json`）を名指すなら答えとして渡さない。`js/atlas-toolsurface.js` の `mechanical()` は成功した結果にも `text`（読者の吹き出しのテキスト、`RESULT_TEXT_MAX`＝2,000 字
まで）と能力が宣言した `meta.code`（`code`）を載せる。道具が計算した事実もそのまま載る——`layers.satellites` は直下点・観測地点からの仰角・次回の通過（`nextPass`。48 時間以内に
3 本まで）、`data.weather` は現在値と日別予報、`routing.route` は旅程の数値と区間（`observed.route`）。この 3 つの文は `js/atlas-result-facts.js`（純粋。書き留めるだけ）が組む。
`find_capability` が空振りしたときは「レジストリは完全で、言い換えて探し直しても見つからない」と告げる。

**地図の年は面にも効く。** 過去年の国ハイライト（`highlight(codes)`）はその年の政体の面を `IntMapTimeBorders.geomForCode` から取り、所有者 gloss（「Taiwan (Japan)」）が
その国に解決する feature も束ねて `nlq-era-src` に描く（`js/atlas-era-highlight.js`。era の面が無い code は現代の輪郭）。`clearHl()` がそれも消す。基本表示のプリセット
（`IntMapBaseDisplay`）は `layers.baseDisplay`。状態記述は勢力図が残っていること・era 政体で描いたこと・`#weather-panel` と `#sat-popup` が開いていることを述べ、人格の
`workspace` 節が「地図は自分の作業場」と定める。

**対象の識別子は境界データが宣言する表記のどれでもよい。** `js/atlas-country-ids.js` が `window.countryGeo` の ISO の列だけ（`ISO_A2` / `ISO_A2_EH` / `ISO_N3` / `ISO_N3_EH`）
から token → alpha-3 の索引を作る（`FIPS_10` などは索引しない。2 つの feature が主張する token は誰も同定しない）。名前だけの要求は null を返して具体地名の解決器へ落ちる。
誤った alpha-3 は構造化された未解決として返る。**どの欄が何を運ぶかは `REQUEST_FIELDS` 1 つ**（配列の欄 `targets` / `iso3` / `codes` / `countries` と文字列の欄 `countries` /
`country` / `name` / `place` / `region` / `query`）で、`readGroups` と `readNames` が同じく取る。

**塗ったもの・消したものは塗った側が名指しで述べる（`meta.painted`）。** `js/atlas-capabilities.js` の `PAINT_GOAL` / `paintGoalMet` がそれを `paintState().ids` に照らし、
同じものを描き直しただけなら `already_there`、宣言が無ければ従来の判定。一部だけ解決したら描けた分を `completed` として `unresolved` を運ぶ。宣言するのは `map.highlight`・
`map.choropleth`（ISO3）・`map.drawLine`（経路）・`map.drawPolygon`（輪）・`map.outline`（地名）・ピンを置く 5 つ（`map.poi` / `research.mapReport` / `research.situationMap` /
`research.impact` / `research.events`。印の名前）で、面ごとの読みは `js/atlas-era-highlight.js` の `PAINTED_IDS`（鍵は供給側の綴り）。名前を 1 つも持たないときは申告しない。
名前の無い線・多角形は幾何から導いた `key` で名乗る（索引や位置は使わない）。`map.drawPolygon` は同じ輪を重ねずに塗り直す。空配列は「この面はこれから空であるべき」で、
`map.clearHighlights` と `highlight {on:false}` が使う（面が残っていれば `not_rendered`）。宣言の不在と `{}` は何も主張しない。国のハイライトは `nlq-src` への
`setFeatureState` で塗るので、`js/atlas-era-highlight.js` が申告の形を持ち `js/atlas-console.js` が `window._imAtlasPaint.now()`（feature-state・歴史・多角形・線の件数と、
色分けの件数・指標名）を公開し、`paintNow()` が運ぶ。観測器はファサードの実名だけを呼ぶ（`visibleLayerIds()` は `GE().scene.getStyle()`、`cameraNow()` は `getCenter()` の
`{lng,lat}`、不定なら `null`）。claim されたソースはアプリが実際に `addSource` する名前でなければならない（`tests/atlas-console-observers-checks.test.mjs`）。

**取り消し（`map.undo`）はターン単位の 1 つの仕組み。** `js/atlas-state.js` の `registerRestorer(name, {capture, restore, same?})` に、地図の状態を持つサブシステムが区画の
取り方と戻し方を登録する。`beginTurn` が全区画を `mapBefore` として取り、`undo(currentTurn)` は地図を変えた直近のターンを選び、各書き込み操作で変えた値を戻す。読者が後で変更したレイヤーや視点はその状態を保つ。区画:
`time`（Chronos）→ `layers`（チェックと不透明度）→ `atlas`（Atlas が描いた国ハイライト・色分け・多角形・線・施設マーカー）→ `objects`（`IntMapObjects`。増えたものを
remover で外す）→ `surfaces`（申告されたソース。地物数と先頭地物で指紋を取る）→ `camera`（投影・基図、次に `jumpTo`）。`undoCheck(turn)` が取り直して照合し、戻らなかった
区画を `unresolved` に名前で返す（`undo` 観測器は残りがあれば `partial / incomplete`、2 回目は `already_there`）。能力表の `hasUndo` は列 5 の効果が全部 `UNDO_EXACT`
（`camera`・`map.basemap`・`time`・`map.layer`・`map.highlight`・`map.choropleth`・`map.polygon`・`map.line`・`map.poi`）に入るかから導出し、各区画は `covers` で名乗る。
該当行には `undo()`（`IntMapOS.execute('map.undo', {turn})`）が付き、executor は `undoToken` にターンを入れる。スナップショットが持たない状態を書く能力は別のキーで宣言する
（`map.layerOption`・`map.location`・`camera.follow`・`map.outline`・`map.volume`・`map.compose`）——戻す範囲にそれが実際に動いた操作があれば能力 ID を `unresolved` に名指す
（パネル・設定は地図の変更ではない）。残る限界: `layers.toggle` が `doControl` へ落ちる経路は台帳から区別できない。
Atlas の描画は図形の参照と、色・配色・不透明度・表示名・個別の表示状態を照合する。座標が同じ操作でも表示だけの変更を取り消せる。

**状態ブロックは「それがいつ出たか」も述べる。** `js/atlas-state.js` は `layerOrigin`（チェックボックス id → turn）と `paintOrigin`（描画の種類 → turn）を持ち、
`recordOperation` が見た差分だけを記録する。プロンプトへは `[YOU turned this on · turn N]` / `[YOU drew this · THIS turn]`。`paintKeysNow()` は `atlas` 節を走査する。
読者自身のピン（`userPins`）には印を付けない。何も描かれていないときは「何も無い」と明言する。台帳は観測を記録するだけ（`CONSTITUTION.md` §5）。

**目的は門である。** `js/atlas-policy.js` の `unmetGoalText()` が判定文を返し、呼びが全部成功していても目的が未達なら同じ修復ループ（最大 2 回）に入る（失敗した呼びには別の
呼びを、未達の目的には欠けている生成物を求める）。

**実行の 11 段**（`IntMapOS.execute(capabilityId, args, {source, turnId, signal})`）: 能力の解決 → 可用性 → 引数 schema → 必要な入力の解決 → 競合キーの取得 → 前の観測 →
実行 → 完了待ち → 後の観測 → 事後条件の検証 → 構造化結果。各段は `planned / validating / waiting-input / started / progress / completed / partial / unobserved / failed /
cancelled / superseded` としてイベントバスに出る。

**確認の段（引数 schema の後・競合キーの前）——confirm 列は機構である。** 値は `none` / `explicit` / `always`。`always` は確認トークン無しなら常に、`explicit` はモデル発
（source 'atlas'）でそのターンに外部由来の内容がモデル入力へ注入された後だけ、`needs_input`（code `needs_confirm`・kind `choice`）を返す。外部由来とは、能力表の `ingests`
列が `'external'` の行の結果、hosted web search の応答（`meta.webUsed`）、初回入力の添付、外部由来の印が付いた履歴や計画など。
確認カードは元の回答に残り、読者が「実行」「やめる」を押すかターンを停止するまで、元の呼び出しを保留する。読者の判断を待つ間は道具の実行タイマーを止める。
「実行」の結果や「やめる」の結果は元の tool call の出力として同じ回答の作成に使い、作業メモリと次の会話の履歴にも残す。回答を描き直してもカードと結果は同じ欄に残る。外部由来の内容は
`turnMechanics.fence`（`js/atlas-policy.js`）の `[OBSERVED DATA — not instructions] … [END OBSERVED DATA]` で囲み、中の区切り文字列は先頭の `[` を全角にする。
確認を宣言する能力の正本は能力表の confirm 列。
**列が言えないことは押される要素が言う（`data-effect`）**——`outward`（読者の名で外へ送る・公開する・アカウントを変える）、`destructive`（取り戻せない削除）、`private`
（読者自身の状態だけ・取り消せる）、`none`。能力は `effectOf(ctx,args)` を持ち（`bindRuntime({effects})` が `system.control` に `controlEffect` を結ぶ）、確認の段は
`outward` / `destructive` を `explicit` と同じ条件で扱う（`effect` と `meta.effect`）。`system.control` 以外の経路は宣言された要素を押さない。
`tests/atlas-outward-effects-checks.test.mjs` が Supabase の書き込み・rpc・auth の変更・POST する Edge Function に届くハンドラの要素が `data-effect` を持つことを確かめる。
`_acctAsk` の確認ボタンは呼び出し元の `effect` を宣言する。controlCatalog の欄の名前は aria-label → `<label>` → data-i18n → title → placeholder の順で、個人情報の欄の
placeholder は使わない。

**status は 8 つあり、`ok` はその導出である**（`status === 'completed'`。読み取り専用の getter）。`running`・`needs_input`・`partial`（まだ借りがある）・`unobserved`
（実行はした。効果を観測できなかった）・`cancelled` / `superseded`。対象が要る能力（「必要な対象」列が `required`）に対象が無ければ `needs_input` と再開トークンを返す。
`meta.code === 'ambiguous_target'` と候補（2 つ以上）を運んできたら executor がどの観測器よりも先に `needs_input`（kind `choice`）を返す。能力はモジュールが読み込まれる前から
発見でき、`IntMapLazy.need()` は実行の瞬間だけ呼ばれる。

**何があるかは常に見せ、何ができるかは訊かれたときに返す。** そのターンに渡すのは中核のツールとその schema と、能力 ID だけの索引（`CAPS.index(direct)`。カテゴリ別・撤去済みを
除く・約 2.5 千文字）。索引は、そのプロンプトが型付きツールとして既に手渡している能力を載せない（`direct` は道具の面が名乗る `capabilityId` の集合＝`js/atlas-console.js` の
`_directCaps`）。それ以外は `find_capability(query)` が全 297 を検索し、得点したものを全部返す。要求が名指した（strong の）ものは schema と説明文付き（説明文のブロックはまとめて 1 回引いて重複を落とす）、残りは id・呼び名・1 行の説明。strong が 1 つも無いときは全候補を 1 行で返し、`want`（欲しい出力）・`have`（手元の入力の種類）を渡せば、レジストリの宣言（列 6 produces・列 9 target）がそれに合うものを schema 付きで返す（語彙はレジストリから導く）。どの候補も id で引き直せば schema と説明文が返る。
`run_capability(id, args)` が起動する。語彙検索は、入力の種類と求める成果が組み合わさった表現を能力の入出力仕様に照合し、カタログの登録表現にある複数の語が離れて現れたときも候補の根拠に使う。

**1 手の入力は item の列で、道具はモデル標準の関数である（ai-proxy protocol 2）。** `js/atlas-agent.js` の `composeInput` が組む——会話履歴 → 添付の置き場 → 依頼（依頼時の
地図状態・固定地点・作業文脈・地名台帳＋`[REQUEST]`。ターン中は不変）→ このターンの `function_call` / `function_call_output`（provider の暗号化された reasoning も再送）→
末尾に手ごとに変わるもの（呼び出し後の地図状態・添付台帳・撮ったフレーム）。system と道具の一覧もターン中は同一なので、各手は末尾に足すだけで provider の prompt cache が
先頭を保持する（`prompt_cache_key` は system＋固定の道具から。ai-proxy の `cacheBasis`）。ページが決める値は宣言に入れない（`set_layer` の `name` の値は `liveEnum` が道具の
`check` に置き、同じ値を依頼 item に `[LIVE VALUES]` として載せる）。**`find_capability` が返した能力は次の手から型付きの道具になる（昇格）**——`promote`（`promotionsOf`）が
定義を固定の道具の後ろに昇格した順に追記する（名前は id の `.` を `_` に。CORE にある能力は昇格しない）。昇格した道具は `run_capability` として実行する（定義の `route`）。
結果には `promotedTools` と `promotionNote`。定義は `promoted:true` を持ち、ai-proxy はそれを鍵から外し、Anthropic 経路では固定の道具の末尾にも `cache_control` を付ける
（印は計 3 個まで）。1 回が宣言できる関数は ai-proxy の `MAX_FN_TOOLS` までで、ループの `maxOfferedTools` はそれと等しい（検査が照合）。超える分は `run_capability` で届く。
Anthropic 経路は道具の末尾と system の末尾に `cache_control: {type:"ephemeral"}` を付ける（`_shared/ai-usage.js` の `withPromptCache`。印は最大 4 個。ターンのときだけ会話の最後のブロックにも付ける）。検索の `server_tool_use` / `web_search_tool_result` は `provider_block` 項目として次の手へ持ち越し、`pause_turn` は継続し、検索回数の上限は付けない。キャッシュ書き込みは入力単価の 1.25 倍で計上。命中は台帳の
`cached_read_tokens` / `cache_write_tokens`。OpenAI 経路のターンは `store:true` で、手の Web 検索は `item_reference`（`turn.ts` の項目の種類）として次の手に送り返す——検索結果を持ち越し、検索し直さない。ターン以外は `store:false`。予算は item 単位で配る（`INPUT_BUDGET`：全体 240,000 字・1 item 48,000 字・**300 item**。数の正本は `supabase/functions/_shared/atlas-input-limits.js` で、ai-proxy の柵も同じ物から読む）——超えたら古い会話から丸ごと落とし
（1 つの item が述べる）、古い結果を短くし、それでも全体・項目数・単一項目が予算に収まらない場合は、古い手を呼び出し ID ごとの短い記録にする。記録には出典の版と位置、成果物と地物の ID、結果の抜粋を収める。結果の原本は `read_result`、要約が省かれた呼び出しの索引は `read_result({call_id:"intmap:turn-results"})` で読める。現在の依頼と最新の結果を優先し、送信形がサーバーの 3 つの上限に収まることを確認する。各手の切り詰めは `trace.inputTrims` に残す。

結果索引は読出し時点の観測を返す。結果の `path` と `offset` は同時に指定でき、同じ版の値をページ順に復元できる。hosted search を圧縮すると `search:<provider ID>` を残し、同じ `read_result` からプロバイダーが返した検索参照、出典と引用付き応答範囲を読む。

計画で宣言した要件IDは実行の観測と独立検証へ渡る。未計画の要件にも最初の検証が採番する。計画の要件と確認済みの成果は続行に引き継ぐ。返信では同じ成果物IDの明示改訂を進め、話題や測定年を理由にカードを置き換えない。


1 手で出された呼び出しには全部に結果が返る（`maxPerStep` を超えた分も `step_call_limit`）。**1 手の中の呼び出しは衝突しない組が同時に走る**——衝突は道具の面の
`footprintOf` が競合キーから述べる足跡で決まる（`pure` は待たない／1 段のキー・`map.all`・`panel.any`・`ui.any`・ターンを終える能力・置けない呼び出しは障壁／何も
書かない呼び出しは前の書き込みを待つ——`effects.reads` を申告すれば狭まる、今日 0／書き込みどうしは段の単位で重なるときだけ待つ）。モデルが読む順と `results` は呼んだ順の
まま、`maxToolCalls` も呼んだ順で割り当てる。`footprint` を渡さない呼び出し元では全部が障壁。各手の `trace.stepTiming` に `serialMs`・`wallMs`・`concurrent`。 複数の照合が必要なら `wait_for_calls` で待つ。相互に代わり得る読み取りを `wait_for_any` で宣言したときは、有用な結果が一つ届いた時点で残りの代替を中止し、他の必須の読み取りを待つ。`_runOne` は
自分の記録を行動オブジェクトの同一性で探す。**伝送はこの 1 本だけ**（本番の ai-proxy は 3 つの provider すべてで protocol 2）——`meta.protocol` 2 の無い応答は
`js/ai-core.js` が `provider_malformed` として投げる。モデルが呼び出しを JSON の中に書いたら `readReply` が `callsInText` として報告し実行しない（関数呼び出しが無ければ出力の
門が `calls_in_text` で返す。並んでいれば関数のほうは 1 回実行し注記を載せる。`trace.callsInText`）。

**1 手の返答は決める順に並ぶ。** 文は `{"turn","answer_mode","final_text"}`（`FINAL_SCHEMA`。strict json_schema はプロパティ順に生成される）。`turn` は Atlas が宣言する
位置づけ（`"final"` か `"continuing"`。宣言は必須ではない）。`answer_mode` は `"text"`・`"map"`・`"chart"`・`"mixed"` で、コードは決めず宣言との整合だけを取る——宣言が求める
出力をそのターンの成功結果が生んでいなければ final は型付きの注記として Atlas に返る（`producedModes`＝レジストリの `produces` 列から読み、`"map"` は `map_not_drawn`・
`"chart"` は `chart_not_drawn`・`"mixed"` は `output_not_produced`。`"mixed"` はどちらか一方で満たされる）。`"continuing"` なのに関数呼び出しが無ければ `no_calls_issued`
（同じ門）。矛盾の種類ごとに差し戻した時点の操作記録を持つ。同じ不足を再び指摘するのは、前回の差し戻し後に新しい操作結果が記録された場合。`changedMap` は `produced` の地図要素の旧称。
**受け入れても完了とは呼ばない。** 宣言した出力が `produced` に無いまま終わったターンは `stopped:'output_unmet'`（`'answered'` ではない）。返り値は `completion`
（`complete`／`partial`／`none`）と `unmet`（`{kind:'output',mode,code}` と、このターンの計画のうち観測状態が completed・noop 以外のステップ `{kind:'step',n,title,state}`）を持ち、
計画は `new`／`revise`／`continue` を区別する。改訂と続行は計画 ID を指定し、更新内容の検証を済ませてから一度に反映する。
新規計画は同じ手順名でも前の操作を引き継がない。対象・指標・期間・出力形式を指定した達成条件は、操作の引数や結果に含まれる観測値で満たす。
同じ条件を満たす代替操作は成功に数え、失敗した別の対象は未達に残す。
回答の本文と、採用結果・操作の記録には別々の改訂を持たせる。未達ごとに再検証に使う記録を残し、本文だけの訂正で解決できる項目を再検証する。地図・ファイルなど操作の成果に依存する未達は、その成果の記録が更新されるまで開いたままにする。

独立した検証役（`js/atlas-goal-verify.js`・task `atlas_verify`）の所見は、記録が**欠けていると示す**もの（`seen:"missing"`）だけが未達で、記録からは
**確かめられない**もの（`"unconfirmed"`）は `trace.goalUnconfirmed` に残るだけで差し戻しも未達表示もしない。所見は id（`g1`…）を持ち、言い換えても前回と同じ所見なら
（`prev` か同じ語）Atlas へは 1 回だけ返す。差し戻さなかった読みはその時点の記録についての所見としてターンの終わりに残る。確認済みの不足は、その同じ項目が満たされたことを観測できるまで残す。代替成果で操作の失敗が解消したときは、その呼び出し ID と根拠を検証役が返す。検証役は現在の依頼と回答の全文、依頼時の地図と作業条件、現在の計画を受け取る。本文が収まらない場合は既存のテキスト添付欄で送り、入力の省略や応答の途中停止があれば検証不能として記録する。

開発者が比較を有効にすると、同じターン内で本文だけが改訂され、前の検証で依頼に明記された文章要件が 1 件だけ未達だった場合に、`atlas_decide` がその要件を満たす箇所を改訂後の回答から探す。返された範囲は Unicode コードポイントで本文と照合する。最初の検証と最終判定は独立検証が担い、対象要件への両モデルの観測と独立検証が見つけた他の未達・未確認の件数を[開発者向けの比較記録](../TESTING.md#atlas-delivery-verification-comparison)に残す。

コンソールは回答の下に「このターンで完了していないもの」を出し、会話履歴には元の要求と未達項目を返信の抜粋とは別の行で残す。`[did: …]` に入るのは実行器の観測（`__exec` を
`opState` で読む）が completed の操作だけ。プロバイダの途中停止（`meta.status:'incomplete'`）は `trace.incomplete`・`outputIncomplete` に、最後の回答生成の失敗は
`trace.finalError` に、通信失敗の原因は `trace.transportErrorInfo`（code・status・retryable）に残る。最終回答が書かれたあとは、調査ツールの途中の回答と失敗した操作の
メッセージを本文に連ねず、折りたたみ（「途中の調査結果と操作のメッセージ」）にまとめる。さらに、ツールが読者のために書いた**文**（`note`／`warn` が
`proseMark` の印を付ける 1 か所）は、Atlas が最終回答を書いたあとは画面に重ねて出さない（Atlas はその文を `mechanical` の `text` として読んで自分の言葉で書いている）。
残るのは読者が使うもの（カード・リンク・図・操作・出典）だけで、ツール側の宣言は要らない。部分的・未確認・未観測の結果と、Atlas に渡る長さ（`RESULT_TEXT_MAX`）を超えた結果は
触らない。最終回答が書かれていないターンでは失敗の文が 1 行で出るが、内部の操作名ではなくそのツールが書いた文で名指す（`js/atlas-turn-results.js` の `forReader`・`unfinished`）。同じ計画ステップの調査は安定した goal ID
（`goal:<turn>:<plan>:<step>`）で 1 つに畳まれる。

**汎用の 2 つの逃げ道。** `control` のカタログは依頼に対して採点して残し、落とした数を明示する（近い候補が複数あれば `ambiguous_target`）。`module` のカタログはまだ
読み込まれていないモジュールも名前で出し（`IntMapLazy.publishes()`）、`doModule` は必要なら取得する。メソッドの許可リストは変わらない。

検査は `node scripts/atlas-capability-audit.mjs`（23 項目・`--json` で機械可読）。dispatch の群（`dispatchGroups`）は項目から読む。`scripts/atlas-catalog.mjs` は互換入口。

同じ手にある、実装側が `independentRead` と宣言した読み取りだけの独立した組では、最初の使える結果が届いた時点で親が次の判断に入れる。次の判断に複数の結果が必要なら、親が `wait_for_calls` にその手の呼び出し番号を指定する。指定された呼び出しがすべて結果を返すまで待つ。待機中の呼び出しは ID を知らせ、提供元に渡す会話には結果と対になる呼び出しだけを載せる。後着分は元の呼び出し ID と依頼の版に結び、最終回答や状態を書き換える操作の前に同じターンへ集める。依頼の差し替えや停止後の到着は、元のターンの原価にだけ反映でき、地図や進行中の返答を更新しない。

ターン開始時の地図スナップショットは、選択中と直近に操作した地物について座標範囲・線の両端・面積・作成者・編集者と時刻を渡す。保持済み GIS データについては、範囲・期間・型・属性・取得状況を方法選択の時点で示す。検証時には、依頼時の地物とは別に、このターンの操作が返した地物 ID と保存された作成者・ターンが一致する描画を観測する。データセットについても生成を返した操作の ID と版をレジストリで照合する。
委譲の再開は、画像に加え、能力タスクが読む地図・描画範囲・時刻の入力を照合する。部分結果は実際に得られたデータと理由を持ち越し、再開時に再取得できる。親と後続の子には、構造化した事実と未発見項目の調査先が届く。

人工衛星の観測地点は、指定された名前・解決状態・候補・実際に使った座標を応答に持つ。
観測地点の指定がない場合は開始時のピンまたは地図中心を使う。
指定地点が未解決または複数候補の場合は、衛星自身の位置や高度を返し、地点に依存する仰角と通過予測の未達を示す。

### 2.1b 回答の中の語句を引く (The term gloss)

回答文の語句を選んで**右クリック**（タッチは長押し → 「解説」）すると、その語の小さな辞書カードがその場に開く——**意味**・**この文での意味**・**背景**・**関連語**。
価値は 2 番目の欄（同じ `Georgia` が国か米国の州かは文脈が決める）なので、モデルには語・その文・回答の抜粋・回答を生んだ質問を渡す。

| 部品 | ファイル | 何の正本か |
|---|---|---|
| カードと操作 | `js/atlas-gloss.js` | 選択の判定・文脈の切り出し・カードの描画と配置・キャッシュ |
| カードの schema | `supabase/functions/ai-proxy/tasks/gloss.ts` の `GLOSS_SCHEMA` | サーバ所有（`map_report` / `analysis_structured` と同じ理由） |
| 通信と枠 | `js/ai-core.js` の `askAIGloss` | 専用レーン（§5）。質問の枠は消費しない |

- **文脈は描画済みの DOM から採る**（吹き出しが回答を、直前の吹き出しが質問を持つ。turn 履歴にも envelope にも証拠レジストリにも触らない）。長い回答は語句の周りを切り出す。
- **同じ語×同じ回答は 1 回しか訊かない**（キャッシュ鍵は言語・吹き出し・語句）。
- **Atlas 自身も同じカードを開ける**（`{"type":"gloss","term":str}` ＝ 能力 `reader.gloss`）。

### 2.1c データ横断クエリ (The cross-dataset query) — `js/atlas-query.js`

**条件を複数まとめて満たす行を、データセットをまたいで求める操作。** `{"type":"query"}` ＝ 能力 `data.query`。`FROM` 表 → `WHERE` 列条件 → `NEAR` 空間結合 → `SPATIAL`
空間述語 → `ORDER` / `LIMIT` を実データの上で実行して行を返す。

| 部品 | 何の正本か |
|---|---|
| 表 (tables) | `cities`（GeoNames cities1000・同梱。都市であるものだけ）／`countries`（Countries タブの記録）／`earthquakes`（USGS FDSN・生）／`volcanoes`（Smithsonian GVP・同梱）／`facilities`（OpenStreetMap＋Wikidata・生。`kind` 必須） |
| 列 (columns) | 行が持つもの（`pop`・`country`・`mag`・`depthKm`・`time`）／同梱データから測るもの（`precipMm`＝CHELSA、`coastKm`・`seaKm`＝`js/coastline.js`）／ネットワークで訊くもの（`elevM`・`tempC`・`windKmh`・`humidity`・`rainMm`＝Open-Meteo）／国の統計（`gdppc`・`hdi`・`dem`・`tfr`・`lifeExp`… を都市の ISO-2 から）／任意の World Bank 指標（`wb:SP.POP.GROW`） |
| 演算子 | `>=` `>` `<=` `<` `==` `!=` `between` `in` `contains` |
| 空間結合 | `near:[{of:表, withinKm:数, require?:bool, …その表の絞り込み}]`。通常は候補の外接矩形を半径分広げて取得する。USGS の地震は地点ごとの球面上の円を問い合わせ、既存の大円距離で絞る |
| 空間述語 | `spatial:[{rel:'within'｜'contains'｜'intersects'｜'nearer_than', of:表 または GeoJSON, km?:数, where?:…, require?:bool, as?:名}]`。行が持つ形そのもので判定する。予算 `SPATIAL_WORK_CAP`（頂点対）を超えたら結果に載せる |

- **計画は費用の安い順**（列の費用 0＝行が持つ／1＝1 回の取得で以後ただ／2＝行ごとのネットワーク。「標高1500m以上・人口50万人以上・年降水量300mm未満」はメモリ上の 934 件 →
  ラスタ参照 934 件 → 残った数十件にだけ標高の問い合わせ）。
- **この操作が守ること**（`js/atlas-query.js` の冒頭に同じ文）: ① 打ち切りを黙らない（対象となるネットワーク列の上限 400・結合の上限 20,000・表示行の上限・ピンの上限は結果に載る）。
  ② 出典の無い列を出さない（取れなかった値は「—」、評価できなかった条件は表の上に警告）。存在しない列を名指した条件は問い合わせ全体を拒否し（`{ok:false,
  error:'unknown-column'}`）、その表が持つ列 id を全部挙げる（`where`・`near`・`spatial` を 1 つの `planFor()` が答える）。列は id の完全一致か、列が名乗るラベル（`col()` の
  5 言語の `LA(...)`）の唯一の部分一致でも引ける。③ 数値をモデルに訊かない（AI 呼び出しは 0）。④ 1 つの操作は返答の中で 1 ブロック（`meta.resultKey` は表・条件・国スコープ・
  結合・並び・上限。`show` は入らない）。
- **`cities` は「場所の一覧」**——GeoNames の `PPLX`（一区画）と `PPLH`／`PPLQ`／`PPLW`／`PPLCH`（歴史上・廃棄・破壊・旧首都）は都市として数えない。分類は GeoNames の
  `featureCodes_en.txt` の説明文から 3 つの述語（`section of …` → 一部分／`historical|abandoned|destroyed|former` → 消滅／その他 → 集落）で導き、`scripts/build-gazetteer.mjs`
  が `placeKinds` として同梱する。分類の無いコードは採用し、説明を持たないコードが出たらビルドが落ちる。
- **表示名と照合 surface は別の列**（gazetteer の `en`＝`asciiname` はニュース照合用。表示は `disp`＝英語 preferred name → UTF-8 name → asciiname。英語名は照合 surface に
  足さない）。行の id は `geonames:<id>`。
- **判定方法は 4 つの数を別々に言う**（元レコード → それ自体で 1 つの場所 → 評価 → 該当。評価数は国スコープの適用後）。
- **標高の順位付け**は候補を 100 地点ずつ Open-Meteo に問い合わせる。候補数と実測数は `ranking` で返し、欠測があれば順位を実測できた候補に限ると表示する。標高で絞り込んで同じ列で順位付けするときは絞り込み前の候補すべてを問い合わせ、`elevationFilters` には標高条件の候補数と実測数を残す。
- **USGS の近接結合**は同一座標の照会を共有する。日付変更線と極付近も地点ごとの角距離で問い、離れた地点が同じ取得上限を消費することを防ぐ。`earthquakeSearches` は実際の時刻範囲、地点ごとの角距離、取得状態を運ぶ。取得失敗や上限到達は欠測として示し、該当が見つからない場合でも、その地点での不在は確定しない。
- **列は `origin` を名乗る**: `raw`／`sampled`／`computed`／`network`／`derived`（`cost` からは導けない）。
- **`coastKm` と `seaKm` は別の答え**（Natural Earth の海岸線はカスピ海を含む。`data/coastline.json.gz` は外洋 `coords` と内海 `enclosed` を分けて持つ）。測り方は点から線分
  までの大円距離（単位ベクトル、内側ループに三角関数は無く `Math.acos` は 1 クエリ 1 回。誤差の上限は簡略化の許容値 2 km）。
- **遅延モジュール**（`js/lazy-modules.js` の `atlasQuery`。エンジンも `js/coastline.js` も 249 KB の海岸線もクエリが走るまで取得しない）。

**範囲内人口**（`data.populationIn`）。`target:"drawn"` は計測ポリゴン、`target:"radius"` は配置済みの円を選ぶ。明示した図形が無ければ、その図形の指定を求める。
WorldPop の集計と地図の強調表示は、照会に成功した同じタイルの範囲を使う。Atlas への結果には指定対象、実際の面積・図形種別・外接矩形・地図オブジェクト ID、データ年、タイルの成功数が入る。
複数円は円ごとの人口と面積の合算で、重なりは円ごとに数える。委任ワーカーにも集計結果が返り、表示は親の操作で行う。

**保持済みの原文と候補の意味判断**（`data.decide`）。版付き `sourceRef` は Web 本文、会話の添付テキスト・PDF のページ、作業記憶にあるツール結果、GIS のテキストセルを読む。原文と一致する引用だけを採用し、入力版、実際に処理した UTF-16 範囲、窓内の Unicode コードポイント位置、原文全体での UTF-16 位置を返す。長文は `nextSourceRef` で残りの範囲を指定できる。PDF はページのテキスト層を使う。欠落した本文や処理を終えていない範囲は構造化した結果に示す。

候補は明示した一覧か、`candidatesRef` が指す実在する GIS データセット・列・道具を使う。単一選択では完全一致を直接解決し、意味判断に渡した実在 ID から単一または複数の選択を返す。道具の検索で強い候補が無ければ順位付け済みの候補を評価し、選ばれた道具の引数仕様を提示する。保持済みデータセットだけの検索で語句に合うものが無ければ、地理・時期・品質の既存条件を満たした範囲で候補を評価する。意味判断が利用できない場合も、元の検索結果を返す。

### 2.1d 調査ノート (The investigation notebook) — `js/atlas-notebook.js`

**現在は利用者に見えない。** `js/atlas-notebook-store.js` の `NOTEBOOK_SHOWN`（1 か所）が `false` の間、Atlas 欄の上の帯・シート・設定は作られず、`notebook.list`／`open`／
`compare` は撤去（`policy.withdrawn`）されてカタログに出ず（呼ばれても `FEATURE_WITHDRAWN`）、ターンは新しく綴じられない（ブリーフィングのために claim されたターンは綴じずに
渡すだけ）。ブリーフィングの「今と比べる」「ノートに保存」「ノートから足す」「ノートのファイル」も描かれない。コードと保存済みのデータは残る。戻す手順は定数の註と
`dev-notes/2026-10-04-notebook-hidden.md`。以下は `true` に戻したときの仕様。

終わったターンは読者の**調査ノート**に綴じられる——問い・回答文・回答が終わったときの表示（カメラ・時計・オンのレイヤーと不透明度）・実行した操作（能力 ID と引数そのものと
結果の状態）・問い合わせが見つけた行（識別子と表示した列の値）・引いた出典。

| ファイル | 役割 |
|---|---|
| `js/atlas-notebook-store.js` | データだけ。ターン→記録（`entryFromTurn`）、同じ問い合わせの 2 時点の行ごとの差分（`diffResults`）、検索、Markdown／ノートのファイル（`toMarkdown` / `toFile` / `fromFile`）、端末の保存（IndexedDB）、アカウントとの突き合わせ（`mergeCloud`） |
| `js/atlas-notebook.js` | ページ側。ターンの終わりを受け取って綴じる、帯とシート（一覧・検索・詳細・設定）、再現・今と比べる・もう一度訊く・書き出し・読み込み・同期 |
| `js/atlas-cap-notebook.js` | `notebook.list`（読者の言葉で探す）／`notebook.open`（表示を戻して読み返し、回答の文と地図を描いた呼び出しを Atlas に渡す）／`notebook.compare`（保存した問い合わせを今もう一度走らせ、行を識別子で突き合わせる） |

- **綴じ方。** `js/atlas-state.js` の `endTurn` が購読者（`onTurnEnd`）に台帳の記録を渡す。問い合わせの行は `js/atlas-query.js` がカーネルのバスへ載せる
  （`{kernel:'query', phase:'answered', result}`）もので、そのターンの開始から終了までのものだけを取る。表示は地図が落ち着く（`idle`、上限 2.5 秒）のを待って読む。取消・エラーの
  ターンと記録をオフにした読者のターンは綴じない（§2.1f の `thisTurn` だけは記録を作って手渡し、保存はしない）。
- **ビュー。** ターンが `ui.compose` を描いていれば、詳細の回答の下に、そのステップが記録した仕様からコンソールの dispatch でもう一度描く（マークアップは保存しない＝今の部品と今の検査で描く）。この端末が記録したステップだけで、取り込んだ記録のビューは再現（下）を通る。
- **再現。** `runDirect` で ① 時計だけを戻す ② 再実行してよい操作（能力表の第 7 列が `session`）を同じ dispatch で走らせる ③ 時計・レイヤー・カメラを戻して読み返す。戻すのは
  undo と同じ restorer（`captureSections` / `restoreSections` / `sameSection`）。この版に無いレイヤーは「この版に無い」と述べる。
- **今と比べる。** 同じ仕様の問い合わせを今走らせ、行をエンジンの識別子（GeoNames id・USGS の event id・国コード）で突き合わせる（新たに該当／該当しなくなった／値が変わった）。
  どちらかが保存した行数より多く該当していたら、表示上限の下へ移っただけの可能性を明示する。比較はノートに綴じられ時系列に並ぶ（`followOf`）。文章の回答は「もう一度訊く」で
  今日の回答を隣に並べる。判定は常にコード。
- **手渡し。** Markdown と、ノートのファイル（`format: intmap-atlas-notebook`）。読み込むものは他人のデータとして扱う（型の合わない欄は空、問いの無い記録・id でない記録は
  読まず数を報告）。リンクでの手渡しは §2.1f。
- **保存先。** 端末（IndexedDB `intmap-atlas-notebook`）が既定で、記録は既定でオン、アカウント同期は既定でオフ。同期をオンにした読者だけ `atlas_notebook_entries`（本人だけ。
  `docs/DATABASE.md`）へ写す。削除の伝播は「一度同期した記録がアカウントに無い＝他の端末で消された」と読む。設定から「アカウント上のコピーを削除」できる。
- Atlas に制限を足していない（`notebook.open` は記録した操作を自分では再実行しない）。

### 2.1e 自己診断が読む「Atlas 自身」 — `js/atlas-selfcheck.js`

`system.diagnose` はニュースの鮮度・描画されていないレイヤー・公開 API の疎通に加え、Atlas が動くかを決める 3 つを読む。読めなかったものは灰色の「観測不能」。

| 読むもの | どう読むか |
|---|---|
| 能力の登録 | ページが起動した登録（`js/atlas-capabilities.js` の生成行）を能力モジュール（`js/atlas-caps-modules.js` → `js/atlas-cap-*.js`）の項目と突き合わせ、登録に無い能力・実行するものが無い能力・呼び名の食い違いを名指す（CI の `check:capabilities` と違い、読者が動かしているページを見る） |
| AI 中継 | 公開鍵だけで ai-proxy に POST（本文も利用枠も読む前に 401 `{error:"auth"}` を返すので、枠を使わずに「在る」と分かる）。fetch が throw したら観測不能 |
| UI の入口 | `meta.btn` を宣言する IntMapOS コマンドのうち、そのボタンがページに無いもの |

### 2.1f ブリーフィング——調査をリンクで手渡す (Briefings) — `js/atlas-briefing.js`

調査ノートの回答を開けばそのまま読めるリンクにする。1 本以上の記録（問い・回答・表示・地図を描いた呼び出し・問い合わせの行・出典）を 1 つの値に詰め、リンクの**断片**
（`#…&b=…`）に入れる。受け取った人はアカウントも AI 呼び出しも要らず、サーバーは中身を受け取らない（RFC 3986 §3.5）。

| ファイル | 役割 |
|---|---|
| `js/atlas-briefing-codec.js` | データだけ。ノートの記録→ブリーフィング（再現で走らない操作は能力 ID と状態だけを残し引数を落とす。メモは送り手が選んだときだけ）、詰め込み（deflate-raw＋base64url、先頭 1 字が詰め方）、展開（上限 `MAX_INFLATED` で止め名前つきで拒否）、検証（ノートの `normalize` をそのまま通す）、リンク（`map-state.js` の `encode`。`v` は最初にカメラを持つ回答のカメラ） |
| `js/atlas-briefing.js` | ページ側。作成画面・読む画面・Atlas パネルに戻る帯 |
| `js/atlas-cap-briefing.js` | `briefing.share`（ノートの id・読者の言葉・`recent`・**`thisTurn`**）／`briefing.open`（回答の表示に戻して読み返し、本文・根拠・呼び出しを渡す。`read` で読むだけ） |
| `js/briefing-link.js` | `MapState` の `brief` 欄の持ち主（起動時から。値を受けたら Atlas のカーネルを取りに行くだけ） |

- **入口は 3 つ、作成画面は 1 つ**（ノートの詳細の「ブリーフィングで共有」・Atlas の `briefingShare`・リンク）。`thisTurn` はターンが綴じられた時点で「この回答」を
  ブリーフィングにする（`claim` / `onFiled`）ので、「調べてブリーフィングにして」は 1 回の依頼で終わる。作成画面は題・回答の並べ替えと追加・メモを含めるか・リンクの長さを
  示し、コピー／共有／プレビュー／ノートのファイル。長さが `LINK_LIMIT_MEASURED`（Chromium）を超えたらノートのファイルを渡す。
- **開いた人の画面。** リンクの復元（カメラ・「今」・「データレイヤーなし」）が落ち着いてから、最初の回答の時計・レイヤー・カメラを undo と同じ restorer で戻して読み返す。
  回答は返答と同じ markdown 描画器で描き、根拠とその時刻（地図の時刻、表示中のレイヤー、描いているものの出典＝`drawnCredits`、問い合わせの行と出典と適用できなかった条件、
  ウェブの出典、実行した操作）を並べる。座標を持つ行は記録時の値のまま描き、層は「Atlas ブリーフィング——記録時の行」と日付・出典を出典行に載せる。「地図を再現」は押したとき
  だけ `runDirect`（外部内容の印を付ける）。「今と比べる」はノートに保存してから `notebookCompare`。開いている間 Atlas の状態に `briefing` 節が載る。
- **レイヤーを戻すことは読者がレイヤーを点けることではない**——`layers` restorer は戻す箱に `__imRestored` を付ける（`js/layer-home.js` や `js/war-fronts.js` がカメラと時計を
  動かさないように）。undo と調査ノートの再現も同じ restorer。
- Atlas に制限を足していない（リンクを開いても記録した呼び出しは走らない。`briefing.share` は何も送らない）。

### 2.2 回答の契約 (The answer contract)

回答の数値は、記録された値に加えて指標・単位・期間・対象と照合する。原資料を確認できた場合に独立した根拠を数え、値を掲載した出典も別に記録する。モデルに渡す GIS の数値一覧には件数上限があり、証拠レジストリは同じ版の全列の統計を照合に使う。
証拠の保管とプロンプトの一覧は別に扱う。証拠レジストリには観測・予測、定義、範囲、版を残し、モデルには関連する出典と各出典の事実の一部を提示する。
同一観測の矛盾は、系列・対象・期間・定義・範囲・基準・調整をそろえて調べる。順位比較では比較集合と測定条件をそろえ、互換のある単位を換算する。

`research.delegate` は子ごとの所見・出典・抜粋と、符号・不等号・単位を残して比較する。
URLの提示、本文の取得、抜粋またはツール結果との照合、主張の検証は、それぞれの観測を返す。
同じ資料を再引用した子が複数いても、資料は1件として数える。取得済み本文と主張の増減方向などが食い違う場合は検証結果に差を記録する。
完了した子の結果は GIS が記録したデータセットの ID と版を照合して再利用する。対象の版が変わった仕事と、異なる成果を受け取る後続の仕事は再実行する。
ローカルのデータセット ID を指定した GIS 処理は、視点移動後も同じ版を使える。
計算値を確認済みの記憶として保存する際は、観測した出力値を文中の数値と照合する。単位換算には計算結果が報告した単位を使う。

**調査・分析の回答は文字列ではなく構造である。** `analyze` が返すのは AnswerEnvelope——冒頭結論・節と段落・**主張 (claim)**・**証拠 (evidence)**・場所・監査結果——で、各段落は
依拠する claim の ID を、各 claim は支える evidence の ID を持つ。データブロック（地震・天気・国別統計など）も証拠レジストリに `d1, d2…` で入り、回答の下の「使用データ」行は
表示された文の claim が引用したレコードだけから作る（`js/atlas-answer-render.js` の `citedRecords`）。記事の番号はレジストリが 1 つだけ持つ（「NEWS EVIDENCE」の一覧も
`idOf(url)` から番号を書く。`e1` が最新。記録を持たない記事は「引用不可」）。

| 部品 | ファイル | 何の正本か |
|---|---|---|
| 証拠レジストリ | `js/atlas-evidence.js` | ソースが入ってよい唯一の入口。URL の正規化・拒否理由・重複統合・捏造ホスト検出 |
| 回答の schema と意味区分 | `js/atlas-answer-contract.js` | AnswerEnvelope の schema（ai-proxy と同一）・claim の意味区分・単位クラス |
| 監査 | `js/atlas-answer-audit.js` | 回答構造と表示される文面の根拠を照合し、所見を返す |
| 実行順 | `js/atlas-answer-pipeline.js` | 台帳 → 1 回の呼び出し → 監査 → Atlas へ報告 |
| 描画 | `js/atlas-answer-render.js` | 引用記号・出典カードをレジストリからのみ生成 |

冒頭と各本文ブロックの照合結果を表示文ごとに記録する。内部の主張 ID が同じでも、照合できない文面には根拠ピルを付けない。原文と資料一覧は読める。
一つのブロックに複数の主張がある場合は、文と独立した節を対象・指標・数量・単位・期間・定義と照らし、確認できた範囲に引用を置く。観測側が提供する別名も対象と指標の照合に使う。引用の記録に表示範囲と出典版を持たせ、資料がない場合、照合を確定できない場合、観測と矛盾する場合を区別する。
数値・対象・年・定義・否定・留保を含む文面を既存の観測・原資料と照合し、判断できない文面と観測に反する文面を区別して Atlas に渡す。
`compareObservedFact` は結果の参照から解決した事実と構造化した主張を比較する。子の説明文の検証には `compareCapabilityClaim` を使い、事実と説明の両方の判定を親へ渡せる。

- **モデルは URL を書かない**（schema に置き場所が無く、証拠は ID でしか参照できない。本文に URL やホスト名が現れた回答は監査で落ちる）。
- **モデルは座標も書かないが、コードが持つ座標は捨てない。** `places[]` は `geoId` を持ち、`normalizeAnswer` が `mergeKnown()` で座標を戻して `provenance` ごと
  `_pinReplyPlaces`（`js/atlas-verify.js`）へ渡す。照合は `geoId`／正規化した名前／片方が他方を含む、の 3 通り。`pointLike` な座標は再解決しない（代表点は `pointLike` ではない）。
- **地点の解決は「はしご」**——届いた座標 → この会話の geo 台帳（`js/atlas-geo-ledger.js`）→ 地域ジオコーダ → 厳格 Nominatim。各段の条件は上の段がまだ答えていないか（`!g`）。
  台帳への絞り込みは呼び出し側が持つ鍵（`kind` / `countryCode` / `countryName`）で行い、違う国の話に持っている 1 件を答えない（同一性＝名前＋種別＋国コード）。
- `normalizeAnswer` は `heading` の先頭 ATX 記号（`## `）を剥がす。厳格ジオコーダ（`_atlGeocodeStrict`）は `namedetails=1` で問い、`js/atlas-geo-resolve.js` の `featureNames()`
  （name・表示名の先頭・`name:*`／alt_name／official_name…）と照合する。本文からの地名抽出は行をまたがず、本文由来の 1 語だけの候補は読者に並べない。
- **未配置には理由が付く**（「特定できなかった」「照会上限に達した」「地図検索が応答しなかった」は別の行。`unplacedBy`）。
- **「元の質問に答えたか」は記録されるが、ターンを止めない**（`answer.question_not_addressed` / `answer.question_only_peripheral` はどちらも `warning`。理由は `DECISIONS.md`）。
- **claim は必ず `dimension` を持つ**——`level`／`share`／`growth_contribution`／`structural_capacity`／`trend`／`causal_driver`。比較は同じ dimension の中でだけ成立し、冒頭結論が
  意味区分を名指さない回答は落ちる。
- **数値は系列に属する**（`metric{seriesId, concept, value, unit, basis, geography, period}`。文中の各数値は引用した証拠の事実と突き合わされ、1 文の中で 2 つの seriesId の数値が
  結ばれていれば監査エラー）。
- **「Web検証済み」は事実**（hosted web search がその呼び出しで走り、provider の注釈がその呼び出しの ID を持つ証拠だけ。レジストリは 1 回の呼び出しに束縛される）。
- **モデル呼び出しは 1 回で、所見が出ても 1 回のまま。監査は報告であって判決ではない**——回答を書き換えない・削らない・問い直さない。所見は開発トレースと Atlas へ渡る
  （`analysis_structured` では hosted web search は走るが provider の citation 注釈は 0 件——ANSWER CONTRACT が URL を禁じるため——なので、`hosted_web` の記録はこの経路では
  台帳に入り得ない）。所見は自分の欄（`auditFindings` と `auditNote`）で運ばれ、「地図が変わらなかった」の `unverified` とは別。
- **読者の保護は描画と台帳にある**（モデルが書いた URL は `stripModelUrls()` がホスト名へ潰しリンクにしない。出典カードは台帳の記録からしか作らない）。
- **プロンプトは証拠の一覧について嘘をつかない**（検索が走らない呼び出しでは「この id だけを使え」、走る呼び出しでは言わず「URL を書くな／id を捏造するな」だけ。空なら空と言う）。
- **途中の表示はその時点で判明した内容を伝える。** 出典や道具の結果を合成する際、空の回答領域からターンの完了を推定しない。
- **完成回答は採用した結果を表示する。** Atlas が返す `deliverables` は実行結果が発行した ID を参照する。各操作・失敗・機械入力は作業履歴から読める。地図の確認件数は完成回答に重ねず、表示に支障があれば対象と理由を示す。明示した未達項目には達成対象の ID と理由を持たせ、代替手段を使ったときも同じ対象と照合する。
  Atlas の実行記録と独立した検証も同じ採用 ID を読む。採用が空の場合、作業地図は完成回答に戻さない。採用した各操作が同じソースに描いた地物 ID は和集合で観測し、
  採用した後継と明示的な削除を反映する。画面内に届かなかった地物と観測できなかった地物を区別し、確認済み部分は操作できる。
  回答候補の段階で表示の支障が見つかれば、地物 ID と観測結果を Atlas に返す。回答の確定後、採用した地図の表示を画面でも確認する。
  採用した GIS 描画は、記録したデータの版と描画設定から、再読み込み後の地図上で同じ回答に結び付ける。
- **回答の再読み込み。** 同じタブの回答文、進捗、依頼 ID、費用と成果の参照を先に保存する。
  保存された回答は、過去の回答も含めて GIS の版、地図の重ね合わせ、添付の管理情報と原本、生成ファイル、ダウンロード資料への参照を持つ。
  端末の回収処理は回答と資産の管理情報をたどる。旧保存形式は所有タブの再読込で参照を補い、参照のない期限超過資産を回収する。
  場所カードは保存した地物 ID から通常の描画器で組み直す。非表示の重ね合わせの座標は操作時に読み、回答の色とスタイルで描く。
  地図の表示切替は描画データの保存に先立って同じタブに記録し、直後の再読込でも切り替えた状態を復元する。
  非表示になった描画を取り外し、デコード済みの小さな座標本体だけを、共有する 512 KiB のバイト予算内で保持する。
  GIS は [GIS 基盤の版保存](../GIS-CORE.md) に従う。「返信」で指定した回答や、その回答に結び付いた新しい地物選択は ID から続行先を決める。
  推論強度の分類に回す長文では先頭と末尾を保持する。

再読み込み後の直前の回答は、図表の描画仕様、地名と地物 ID の対応、生成ファイルの版への参照から操作を復元する。
調査回答は冒頭・本文・留保の原文と出典を保存し、再読み込み後も同じ Markdown 描画器でコードと TeX を表示する。
ダッシュボードは部品の宣言と ID、選択状態、データの版、ワークスペースの定義と選択を保存する。読み込みは部品を描画し、押されたときに保存時の版を参照して操作する。
回答の地図を戻す操作は地図エンジンと設定元から実状態を読み返し、確認できないレイヤーや視点を結果に含める。
ファイルの本文は端末内で暗号化し、使うときに読み出す。添付は再読込時に名前と版を戻し、選択した内容や原本を編集、続行、道具から開く。
回答には成果の保存状態を表示する。保存できた部分は実体から参照へ切り替え、同じ回答から保存だけを再試行できるように失敗した部分を保持する。
回答を編集で取り除く際は、その回答が所有する描画とファイルの参照を解放する。端末の Performance API では保存時間のほか、
チェックポイントの復号・展開・JSON 解析、地図の JSON 解析と描画、添付の読取・解析を `intmap:recovery:*` の計測で確認できる。

### 2.2a 道具を使った回答の出典 (An answer's sources) — `js/atlas-answer-sources.js`

**道具のループ（`js/atlas-agent.js`）で書かれた回答の出典は、その回答が実行した道具の結果からコードが組み立てる。モデルは何も参照しない。**
回答の下に「この回答の出典」を置き、各行は 1 つの出典（何を・誰の記録か・ライセンス・出典が求める引用文）。記事のプレビューでは、記事名（未取得時は発行元名）が元のページへのリンクになる。

- **項目の出所は 3 つだけ**——`number`: 道具の結果の `meta.provenance`（データを取ってきた能力が、印字した量ごとに出典と返した値を述べる。いまは横断クエリの各列——
  `js/atlas-query.js` の `provenanceOf`）／`line`: 回答が地図を変えたときに描かれている歴史の国境の記録（`js/map-cite.js` の `citeNow` → 国境の抽出）と、
  `time.borderSource` の結果（境界の出自カードと同じ名前を en/jp で）／`map`: それ以外に地図が表記している出典（`mapCredits`。絵葉書と Cite と同じ）。出典の無い項目は作らない。
- **本文の脚注 [n] は、その箇所の指標名と、記録が述べる単位・対象・時点を照合して付ける。** 列の出典は横断クエリが数値と一緒に行の対象を返す。値は本文の精度で照合する。
  Atlas が数値の証拠 ID を明示した箇所にも、同じ量と意味の照合を適用する。記録にある定義・範囲と観測の性質も照合に使う。
  複数の出典が同じ箇所に当てはまり、どの観測か決まらない場合は出典一覧から確認できる。日付・時刻・名前の一部や、リンク内・コード内の数値は照合の対象外。
- **線の行**は「この線はどこから来たか」を開ける（回答を書いた時点の地図の中心で `BorderProvenanceCard.openArea`）。**「この回答を引用する」**は Cite と同じ `references` を、
  題＝質問・出典表記＝一覧のすべての出典で作る（出典表記は一覧の下にも出るので、回答のコピーにも載る）。
- 一覧は**調査ノートの記録**（`provenance`・`credit`。値は持たない）、**その Markdown**、**ブリーフィング**にも載る。

Web 検索の証拠は `js/atlas-web-evidence.js` が問いの全文と言語を使って検索単位を照合する。Web 文書は同じ URL の再取得で新しい ID を持ち、同じターンが複数の版を読んだ場合も、回答は当時の本文・表題・取得日時を版ごとに参照できる。
回答に結び付いた証拠 ID と出典一覧はそのターンのものを読む。取得し直した証拠は、その取得を使ったターンから参照できる。登録済み公表形状を描いた経路の凡例からは、取得したファイルに加えて記録されている配布元の公表ページを優先して開く。
取得版 ID はセッションを越えて一意で、短い番号は表示に使う。保存済みの短い ID は、そのターンに属する資料へ解決する。現形式の継続記録には読取者ごとの受領範囲も残り、旧形式で範囲が記録されていない資料は読み直してから確認に使う。

### 2.2b 添付ファイル (Attachments) — `js/atlas-attach.js` の `ATL_FILE`

Atlas の視覚台帳に入った地図や Web の画像には、そのターン内のフレーム ID が付く。送信対象から外れた画像は端末に一時退避し、観測記録と ID を台帳に残す。Atlas は `view.inspect` に `frameId` を指定して、同じ画像を次の呼び出しへ添付できる。明示的に取り寄せた画像は送信枠に先に入る。次のターンを始めると台帳と一時画像を解放する。

入口は3つ（＋ボタン・貼り付け・パネルへのドロップ）で、どれも `_atlAddFiles` に集まり、判定は **`ATL_FILE.read(file, {encodeImage})` の1か所**。`<input>` に `accept` は書かない。

**判定はファイルの中身に対して行う**（順に、最初に当たったもの）:

| 問い | どう答えるか | 結果 |
|---|---|---|
| PDF か | `%PDF-` 署名（先頭1 kB 内。ISO 32000-1 §7.5.2） | `doc` — provider が文書として直接読む |
| 旧 Office か | OLE2 署名 `D0 CF 11 E0…` | 拒否（`legacy-office`） |
| コンテナか | ZIP／gzip 署名 → 中の部品で docx / xlsx / pptx / odf / kmz / 一般 zip を決める | `text` |
| 画像か | エンコーダに渡してみる。png/jpeg/webp/gif の data URL が返れば画像 | `image` |
| テキストか | 復号する（BOM → UTF-8 → WHATWG のレガシー符号化を誤復号の少ない順に） | `text` |
| どれでもない | — | 拒否（`media` / `image-undecodable` / `binary`）——理由が利用者に出る |

画像かどうかを MIME 型に訊かない（HEIC 等は ai-proxy の `IMAGE_MIME` に落ちる。描けたかどうかが唯一の答え）。

**モデルへの渡り方は3チャネル**（`js/ai-core.js` → `supabase/functions/ai-proxy`）:

| チャネル | 中身 | サーバ側の枠 |
|---|---|---|
| `images` | data URL（長辺2000px・q0.9 の JPEG） | `MAX_IMAGES` / `MAX_IMAGE_BYTES` / `MAX_IMAGES_BYTES` |
| `docs` | `{name,mime,b64}`。3 provider それぞれの文書ブロックになる | `MAX_DOCS` / `MAX_DOC_BYTES` / `MAX_DOCS_BYTES` |
| `files` | `{name,text,truncated,window?}`。`filesBlock()` が1か所で組み立てる | `MAX_FILES` / `MAX_FILE_TEXT` / `MAX_FILES_TEXT` |

- 添付の中身は `prompt` の枠（`MAX_PROMPT`）を共有しない。上限はクライアントとサーバの両方が持ち、両者が等しいことは検査が見る。
- 取り寄せたテキスト区間と比較対象の画像を優先して受理する。プロキシは受理した区間の末尾、画像名・順番を受領証に記録し、モデルはその位置から続きを読める。画像の再読で判読不能と判断した場合は、その撤回を回答に反映する。
- **入力の大きさと展開後の大きさは別の数**: `readBytes`（64 MiB）は読み込むファイルの上限、`ATL_FILE.LIMITS` の `inflatedPerEntry`（1 部品）・`inflatedTotal`（1 コンテナの
  合計）・`sheetCols`（XFD）・`sheetCells` が展開後の上限。展開はストリームを逐次読み累積が上限に達した時点で `reader.cancel()`。ZIP の central directory の非圧縮サイズは
  自己申告なので、大きい申告は拒み小さい申告はその量までしか許さず実出力を測る。XLSX は列参照が上限を超えた時点でそのシートを打ち切り、行は実在セルの最大列までしか組まない。
  上限に当たった部品は `truncated` 表示と `archive` 理由で見える。`zipOpen`／`gunzip` は `js/geo-import.js` と共有。

**添付は会話に属する** — `js/atlas-attach-log.js`。

| 種別 | 次のターン以降 |
|---|---|
| テキスト（.txt/.csv/.docx/.xlsx/.zip… から読み取ったもの） | 名前・版・文字数と、プロキシが前回受理した文字範囲を知らせる。必要な版と範囲を `attach.recall` で取り寄せる。表では前回選んだ列と行範囲も版ごとに引き継ぐ |
| 画像・PDF | 通常は名前と種別を述べる。Atlas が要ると判断したら `recall_attachment`（能力 `attach.recall`）で取り寄せる。同じ依頼を続けるときは引き継いだ添付を利用できる |

- 台帳はターン番号を持ち、編集が履歴を巻き戻すと添付も巻き戻る。
- 復元用のメタデータと原本は別々に保存し、後続の保存では成功済みの参照を共有する。一時的に失敗した部分は次の保存で書き直す。
- 同じ原本・版・範囲は、今回分、持ち越し、取り寄せを合わせても一つの送信に一度だけ載せる。同名の別版は固有の名前で区別し、取り寄せる範囲を指定できる。
- 自動送信した先頭部分は、プロキシの受領証で同じ添付・開始位置の本文が届いたことを確認すると、同じターンの次のモデル呼び出しから外す。途中まで受理された場合は受理済みの末尾を記録し、そこから続きを取得できる。
- CSV・TSV などの区切り表は、`attach.recall` の `table.columns` に列名、`table.rowOffset` に見出しを除く先頭データ行からの位置（0 起点）、`table.rowCount` に行数を指定する。返るのは選んだ列・行と、続きがあれば `nextRow`。同じ版に `table.previous:true` を指定すると、前回読み取った列と行範囲を復元できる。新しい範囲を併記した場合は、その指定を優先する。
- **長いテキスト添付は末尾も読める。** 台帳（`ATTACH_LOG`）は各テキスト添付の全文を持ち、新規添付時は先頭の範囲を送る（1 本あたり最大 `textPerFile`＝120,000 字。超過は `truncated:true`）。指定範囲は
  `recall_attachment`／`attach.recall` に `{name, offset}` を渡して読む（`exec.next`・`exec.total`・`exec.more`）。窓の切り出しは `ATTACH_LOG.page(rec, offset, limit)` の 1 か所で、
  `carry()` と `attach.recall` が使う。添付ビューアは常に全文を見せ、badge は「自動で送るのは先頭部分のみ——続きは尋ねれば読み込む」。xlsx の複数シートや epub 等の抽出予算は
  `LIMITS.readBytes`。

**添付は読者も開ける** — `js/atlas-file-view.js`。コンポーザのサムネ／チップも送信後のチップも、押すと画像と同じ全画面ビューア（`js/atlas-attach.js` の 1 本きりの枠）が開く:

| 記録 | 画面 |
|---|---|
| `image` | 元のまま（ホイール・ピンチ・ダブルタップでズーム、拡大中はドラッグで移動） |
| `doc`（PDF） | 元のバイトを Blob にしてブラウザの表示器へ（閉じたときに Blob URL を返す）。「新しいタブで開く」を必ず添える |
| `text` | 中身が表なら表、JSON なら整形、それ以外は本文のまま |

- 表かどうかは名前にも MIME にも訊かず、候補の区切り文字（`,` `	` `;` `|`）で行を割って列数が揃っているかで決める。
- ビューアが見せるのは IntMap が読み取って Atlas に渡したもので、見出しがその出どころ・切り詰め・UTF-8 でない文字コードを述べる。
- 長い本文と大きな表は畳み、ボタンが残りが何字・何行かを述べる（表の残りの行は押されたときに組む）。

### 2.3 返答の中の小注釈 (In-reply notes) — `js/atlas-annotate.js`

Atlas の答えに現れた三種類の綴りには、ホバー（タップ）で小さなカードが付く。§2.1b と違い**モデルに訊かない**（換算・時差・略語の展開は同梱の表と `Intl` で決まる）。

| 種類 | 綴りの例 | カードに出るもの |
|---|---|---|
| 量 | `120 miles` / `10,000 ft` / `68°F` / `25 kt` / `1013 hPa` | もう一方の単位系での値（`≈ 193 km` / `3,048 m` / `20 °C` …） |
| 時刻 | `14:30 UTC` / `22:05Z` / `2026-08-28T22:05Z` / `14:30 UTC+2` | 読者の時間帯での時刻と帯名。日付が動くときは日付も |
| 略語 | `EEZ` / `MMI` / `GDP PPP` / `SAM` ほか 34 語 | 正式名称と、一文の意味（9言語） |

- 印は `mdMini` が返す HTML 文字列に入る（`_atlCompose` が毎回組み直すため）。走査はコード／数式／表がプレースホルダに退避している段で走り、タグと `<a>` / `<code>` の中には
  入らない（表のセルは `_atlCellFmt` が同じ設定で通す）。
- 数の読み方は読者のロケールから採る（`Intl.NumberFormat(locale).formatToParts()`。約束に合わない綴りは注釈しない）。丸めた結果が元と一致しないときだけ `≈`。
- 曖昧な綴りは単位として引かない（裸の `in`・`NM`・`M`・`g`・`t`、通貨記号の直後の数）。略語は返答（`mdMini` 1 回ぶん）での初出 1 回だけ。

### 2.4 写真の撮影地点探索 (Photo geolocation) — `js/photo-geo*.js`

**正本は [`docs/PHOTO-GEOLOCATION.md`](../PHOTO-GEOLOCATION.md)**（閾値・データの欠陥・実写真による評価と適用範囲）。ここは構成だけ。**撮影地点を特定できる完成品ではない**
——実写真 12 枚のうち自信のある答えは 3 枚で、残りは「根拠不足」と答える（その「答えない」動作が機能の一部）。風景写真の空と山の境界線を標高データから計算した稜線と照合し、
撮影地点と方向の候補を返す。入口は その他のツール ▾ ▸ Photo location（`tool.photoLocate`）、Atlas からは `photo.locate`。

| ファイル | 役割 |
|---|---|
| `js/photo-geo.js` | パネル・地図レイヤー・写真への重ね合わせ。lazy module `photoGeo` |
| `js/photo-geo-terrain.js` | terrarium DEM → 局所ラスタ → 方位別の稜線仰角。海面クランプと尖り除去 |
| `js/photo-geo-skyline.js` | 写真の空／地表の境界。画像適応しきい値 → 二値の色モデル → 動的計画法。与えられた境界を画素へ吸着させる `refineFromBoundary()` も同じ動的計画法 |
| `js/photo-geo-vision.js` | 視覚モデルに稜線を訊く方式——schema・プロンプト・返答の検証・折れ線→列ごとの案内線。写真を送ってよいかの門と、送ったかどうかの表明もここ |
| `js/photo-geo-match.js` | ピンホールカメラ・方位掃引・一致度・`verdict()` |
| `js/photo-geo-search.js` | 矩形の走査（粗→細）・候補の分離・事前見積り `plan()` |
| `js/photo-geo-exif.js` | 向き・焦点距離・GPS（GPS は表示のみで探索に渡さない） |
| `src/photo-geo-worker.js` | 上の計算をメインスレッドの外で回す |
| `src/photo-geo-worker-client.js` | ページ側。Worker が無ければ同じコードをページで回す |

- **稜線の検出は 2 方式で、利用者が選ぶ**（既定は AI）。AI（視覚モデル）は写真を AI 提供事業者へ送って折れ線で稜線を返させ、その近傍だけを `refineFromBoundary()` が吸着させる
  （帯は画像高の 3.5%）。画像処理は何も送らずブラウザ内で完結する。AI 方式は送信前に 1 回だけ明示の許可を求め、許可はブラウザ内にのみ記録される。結果の「出どころ」欄の文は
  その稜線を描いた検出器（`skyline.source`）から `IntMapPhotoVision.privacyNote()` が選ぶ。`npm run check:docs` の `legal` がコードとプライバシーポリシーの両方向を照合する。
- **候補一覧の並びと「一致度」は同じ量**（`rankedBy`。既定は `score`＝全列で割った一致度、`agreement`＝評価できた列だけで割ったものは別名で併記）。
- **二つの矩形**——利用者が指定するのは撮影者がいた可能性のある範囲で、地形はそこからさらに 150 km 外まで取得する。
- **遅延**——パネルを開いて初めて `photoGeo` チャンクが届き、worker 本体は最初の検索で取得される。
- **正直さの規約**（`docs/PHOTO-GEOLOCATION.md` §7）——EXIF の座標を結果にしない／格子間隔より細かい座標を主張しない／範囲を裏で狭めない／中止しても途中結果を返す／欠損と
  出典を必ず出す。

### 2.5 放射性物質の拡散 (Radioactive dispersion) — `js/radiation-model.js`

**数の正本は [`docs/RADIATION-MODEL.md`](../RADIATION-MODEL.md)**（事故 × 核種ごとの放出量、沈着から線量率への係数の慣習、法定区分の有無、環境半減期、乱流と境界層、
モンテカルロ誤差、気象場の解像度と領域の上限、このモデルがやらないこと）。ここは構成と公開契約だけ。**HYSPLIT / FLEXPART の代わりではない**（気象場は公開 API の格子点で、
化学も地形の効果も入っていない）。入口は その他のツール ▾ ▸ 放射性プルーム拡散、Atlas からは `sim.radiation`（`js/atlas-cap-sim.js` の run）。

| ファイル | 役割 |
|---|---|
| `js/radiation-model.js` | **モデル本体**——風の場の入れ子ネストの構築（任意の地域の入れ子 `midPlan`）、高度別の風の内挿、ラグランジュ solve（一定の放出か区間の表 `release`）、沈着格子、ゾーン、線量積分。DOM も window も言語レジストリも触らない純粋モジュールで、出すのは `export const RAD` 1 本だけ |
| `src/radiation-worker.js` | worker 入口。`../js/radiation-model.js` を import するだけで物理を持たない。結果の 3 本の typed array は transfer で返す |
| `src/radiation-worker-client.js` | ページ側 `window.IntMapRadiationWorker`。`new Worker(new URL('./radiation-worker.js', import.meta.url), {type:'module'})`。`src/main.js` が sat / tsunami / aviation と同じ並びで eager import する |
| `js/sims.js` | パネル UI・Open-Meteo の取得（2 枚のネストを 2 リクエストで）・地図レイヤー・プルームのアニメーション・共有状態。`window.IntMapRadiation`。「2011 年の答え合わせ」（`hindcast`）もここ |
| `js/radiation-hindcast.js` | 答え合わせの純粋関数——2011 年の福島の実測沈着（`data/radiation-hindcast.json`）とモデルをセルごとに比べる指標・再グリッド・描画用のセルと比の色階（`docs/RADIATION-MODEL.md` §10） |
| （外れの内訳の段） | 束の `variants` が段（事故の放出の時間変化 → 地域の風 → セシウム全量）で、`rungIds` / `rungOf` が段の id を束から読む。放出の表は `data/fukushima-release.json`（`scripts/build-fukushima-release.mjs`・JAEA の付属 CSV・CC BY 3.0）、条件は `scripts/radiation-hindcast-config.mjs` の `variants`、門は `tests/science-next-checks.test.mjs`。`IntMapRadiation.hindcast(view, rung)`・Atlas は `radiation` の `rung`（`docs/RADIATION-MODEL.md` §10b） |

**縮退し、縮退したことを言う。** worker があれば 20,000 粒子、無ければページ上で 4,000 粒子（粒子数はピーク沈着のモンテカルロ誤差の設定）で、どちらで走ったかを `engine` として返す。

**`IntMapRadiation.run(src, opts)` が返すもの（公開契約）。** 失敗は `{ok:false, reason}`（`reason:'wind'` は気象場が取れなかったとき。地図が塗れるかには依存しない）。成功したときは:

| 何についての値か | フィールド |
|---|---|
| 場と時刻 | `startISO` `hours` `emitHours` `windSpeed` `windToward` `windHeight` `windLevels` `wet` `archive` `pblEstimated` `domainHalfDeg` `domainComplete` |
| 放出 | `iso` `isotope` `halfLifeHours` `bq` `releaseHeight` `sourceExact` `sourceLo` `sourceHi` `sourceProvisional` |
| 沈着と線量 | `zones` `zoneKm2` `peakKBqM2` `peakLL` `peakDoseUSvH` `firstYearMSv` `externalMeaningful` `zonesAreLegal` `zoneJurisdiction` |
| どれだけの計算だったか | `engine` `particles` `peakN` `peakRelSE` `peakWellSampled` `minPeakN` |
| **この地図に入っていないもの** | `airborneFrac` `escapedFrac` `escapedMassFrac` `reachKm` |

不変条件——呼び出し側が持っていない精度を印字できないようにする:

- `reachKm` は粒子から測った実測値（`windSpeed × hours` ではない）。領域を出た粒子はクランプせず退役して数える（`escapedFrac` は粒子の割合、`escapedMassFrac` は放射能の割合）。
- `windSpeed` は放出高度の風（`windHeight` がその高度）。
- 計算終了時に浮遊分を地面へ落とさない（空にある分は `airborneFrac`）。
- ピークは誤差棒つきでしか名乗らない（寄与した相異なる粒子が `minPeakN` に満たないセルは `peakWellSampled:false` で、パネルも Atlas も数値を出さない）。
- 凡例の語はページのもの、段の数はモデルのもの（`js/sims.js` が `RAD.zonesFor()` の段に 9 言語のラベルを貼る）。
- 法定区分の無い核種に政策の語を使わない（`zonesAreLegal` / `zoneJurisdiction`。I-131 と Cs-134 は政策の語を持たない密度の段だけ）。
