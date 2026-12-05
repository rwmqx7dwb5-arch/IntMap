# IntMap — ファイル台帳 (Files)

> **どのファイルが何をしているか**の一覧。`Architecture.md` §3 の本体をそのまま移したもので、
> **節番号は Architecture 側と同じ**（`§3.1`〜`§3.13`）——他の文書からの `§3.x` という参照が
> そのまま生きるようにしてある。
>
> - **正本**: このファイル。`js/` にファイルを足したら**同じコミットで**ここに1行足す。
> - **読む人**: 実装に入る前に「触るファイルはどれか」を知りたい人。
> - **更新条件**: `js/` / `css/` / `src/` / `data/` / `supabase/` / `scripts/` / `tests/` /
>   `.github/` にファイルを追加・削除・改名したとき。
> - `scripts/arch-files-check.mjs` が `js/` の実体とこの台帳を突き合わせる。
> - 全体像・データフロー・不変条件は [`../Architecture.md`](../Architecture.md)。

---


> ⚠ **`js/` の一覧は `node scripts/arch-files-check.mjs --check` が実体と突き合わせる。**
> ファイルを足す・改名する・分割するときは、ここも同じコミットで直すこと。
> 各ファイルの1行説明は、そのファイル自身の先頭コメント（`IntMap · …`）と同じ主題にする。
>
> ⚠ **その検査は「どの段が `js/` の話か」を §3.x の見出しに訊く**（#R694）。見出しがバッククォートで
> 名乗るディレクトリがその段の主語であり、`js/` を名乗る段の中の行頭の `名前.js` だけを `js/` の
> モジュール宣言と読む。**だから見出しからディレクトリ名を落とすと、その段は丸ごと検査の外に出る。**
> 逆に、`js/` のモジュールを他の段（§3.12 の `supabase/` など）に書いても「記述した」ことにならない。
> 以前は §3.1 以下の**行頭の綴り**を無差別に読み、`js/` でないものを手書きの控除表で引いていたので、
> §3.12 の `_shared/` 名簿を折り返して行頭を `radiation-sources.js` にしただけで**正しい文書の上で
> 赤**になった——名簿は「たまたま `js/` にも同名がある5つ」でしか改行できず、**体裁の制約が検査から
> 漏れ出していた**。控除表は3つとも要らなくなった。

### 3.1 ルート

```
index.html                      公開用SPAのマークアップ＋ブート script（919行）。アプリ本体は js/app-body.js
admin.html                      管理コンソール（geo_pins / dashboard_cards / コミュニティ通報 / feedback）。
                                バンドラを通らない独立ページ。Supabase SDK は同梱版を読む
sw.js                           Service Worker。タイル等のキャッシュとオフライン補助。キャッシュ名は
                                バージョン付きで、activate が旧世代を消す。cache-first の対象は
                                「自分が知っているホストの、不変なタイル」だけに限定する。
                                ＋**アプリ本体の殻（app shell）**: ビルドが書き込む一覧（scripts/app-shell.mjs）を
                                install で貯め、ハッシュ付きの資産は殻から、manifest とアイコンは
                                stale-while-revalidate で答える。**文書（navigation）はブラウザがオフラインと
                                言うときだけ**殻から答える（オンラインでは触らない）。殻はビルドごとに名前が変わる
manifest.webmanifest            Web App Manifest（インストール可能にする）。**生成物**——
                                scripts/build-app-manifest.mjs が index.html の <title>・説明、css の --bg-color、
                                IntMap.Icon.png から書く。`--check` が index.html の theme-color 等も照合する
icons/                          manifest と index.html が名指すアイコン（192 / 512〔maskable 兼用〕/
                                apple-touch-icon 180）。同じスクリプトの生成物
science.html / sources.html     読み物2ページ（手法の説明・出典の一覧）。バンドラを通らないので
                                言語一覧は scripts/i18n-langs.mjs が生成する js/locales/_langs.js から読む
about.html / teachers.html     紹介ページと授業での使い方（英語）。ja/about.html・ja/teachers.html が日本語版。
news-map.html / embed-map.html  用途別の紹介——ニュースを地図で読む／記事に地図を埋め込む（英語）。ja/ に日本語版。
developers.html                 開発者向け——埋め込みをページから動かす API（js/embed-client.js）とオープンデータ（api/v1/）。
                                ja/ に日本語版。データセットの表は印（CATALOG_MARK）だけがリポジトリにあり、ビルドが
                                scripts/public-api.mjs で埋める
                                sitemap.xml・robots.txt とともに scripts/landing.mjs が生成する（手で編集しない。
                                文は scripts/landing-text.mjs、見本は js/showcase.js）。Architecture.md §8.6
for-newsrooms.html / press.html / for-schools.html / for-research.html / contact.html / support.html
                                組織向けの紹介 3 ページ・相談フォーム・支援のページ（英語。ja/ が日本語版）。
curriculum.html / school-handout.html
                                単元対応表（3 つのカリキュラムの単元と、開ける地図・授業ツアー・クエスト・「この単元のツアーを作る」）と
                                学校向けの A4 1 枚の案内（ja/ が日本語版）。同じく scripts/org-pages.mjs が生成する。Architecture.md §8.6.5
readiness.html                  導入前の接続診断——許可が必要な接続先の一覧（3 層）と、この端末・ネットワークでの診断（js/readiness-page.js）。
mcp-oauth-callback.html           外部 MCP サーバへサインインしたあとにサービスが戻す先——クエリを開いた IntMap のページへ渡して閉じるだけ（mcp-oauth）。
                                ja/ が日本語版。同じく scripts/org-pages.mjs が生成する。Architecture.md §8.6.6
                                scripts/org-pages.mjs が生成する（手で編集しない。文は scripts/org-pages-text.mjs）。Architecture.md §11
admin-inquiries.html            相談のコンソール（org_inquiries の閲覧・状態とメモ・削除、supporters の掲載）。英語・noindex。
admin-corrections.html          地図の誤り報告のコンソール（map_corrections を世界地図の上に並べ、回答・公開する）。英語・noindex。
                                scripts/org-pages.mjs が生成し、動きは js/admin-corrections.js。公開の記録は corrections.html（と ja/）
                                同じく scripts/org-pages.mjs が生成し、動きは js/admin-inquiries.js
img/showcase/<id>.jpg           見本の地図の画面写真（と共有カード用の <id>-card.jpg・1200×630、アプリ内ギャラリー用の <id>-thumb.jpg・480×252＝カードの縮小）。scripts/showcase-capture.mjs がビルドしたアプリから撮る
s/<id>.html / ja/s/<id>.html    見本ごとの共有ページ（og カード＋その見本の地図への転送）。scripts/landing.mjs が生成する
og-image.jpg                    リンクのカードの絵（本物の JPEG。大きさは scripts/brand.mjs が読んで index.html の head へ書く）
（dist だけ）api/v1/          オープンデータ（catalog.json・countries.json・countries/<CODE>.json・embed.json）。リポジトリには無く、
                                ビルドが scripts/public-api.mjs で書く（Architecture §1.1「オープンデータと埋め込み API」）
（dist だけ）history/ ja/history/ sitemap-history.xml sitemap-index.xml
                                歴史地図の入口ページ（地域 × 日付）とその sitemap。リポジトリには無く、ビルドが
                                scripts/history-pages.mjs で書く（§8.6.2）
（dist だけ）on-this-day/ ja/on-this-day/ sitemap-on-this-day.xml
                                この日の歴史地図（暦の日ごとのページ・暦・日ごとのカードの絵 card.png）とその sitemap。
                                ビルドが scripts/on-this-day-pages.mjs で書く（§8.6.3）
（dist だけ）countries/ ja/countries/ sitemap-countries.xml
                                国別の入口ページ（国ごと・一覧）とその sitemap。ビルドが scripts/country-pages.mjs で書く（§8.6.4）
（dist だけ）history/years/ ja/history/years/ sitemap-years.xml
                                年ごとの世界地図（年ごとのページと絵 world-map.svg・世紀ごとの一覧）とその sitemap。
                                ビルドが scripts/year-pages.mjs で書く（§8.6.4）
（dist だけ）history/polities/ ja/history/polities/ sitemap-polities.xml
                                政体の盛衰の入口ページ（政体ごとのページ・カード card/<中身のハッシュ>.png・世紀ごとの一覧）とその sitemap。
                                ビルドが scripts/polity-pages.mjs で書く（§8.6.4）
（dist だけ）weekly/ ja/weekly/ sitemap-weekly.xml
                                今週の地球（ISO 週ごとのページ・一覧・Atom フィード feed.xml）とその sitemap。
                                ビルドが scripts/weekly-earth-pages.mjs で書く（§8.6.4）
google….html                    Google Search Console 認証用
package.json / package-lock     npm スクリプトと依存。dependencies がアプリに入る依存の唯一のリスト
data-assets.json                **git の外にあるデータ集合の目録**（正本）。集合ごとにパス・中身の sha256・
                                件数とバイト数・それを運ぶ GitHub Release の asset とその sha256。
                                取得は `npm run data:pull`、公開は `npm run data:publish <集合>`（scripts/data-assets.mjs）
.nvmrc                          Node のバージョン（CI・ローカル共通）
.gitattributes                  改行の規則と、**merge のときに生成物・台帳・件数をどう解くかの宣言**（1 か所）。
                                `merge=intmap-generated` ＋ `intmap-merge=json|regen|tokens`（と `intmap-clash`・
                                `intmap-regen`）。解くのは scripts/merge-driver.mjs。自分を生成物・台帳と名乗る
                                ファイルが宣言から漏れると tests/generated-file-merge-driver-checks.test.mjs が落ちる
vite.config.js                  ビルド設定（Vite 8／Rolldown。優先度つきのチャンク group・`resolve.mainFields`・
                                CSS 最小化器・静的アセットのコピー・prebuild フック・MapLibre の worker を
                                同じビルドの entry チャンクにして shared を本体と共有させる `maplibreSharedWorker`）
tsconfig.json                   `npm run check:types`（tsc --noEmit）の設定。checkJs は off で、
                                `// @ts-check` を持つ js/ ファイルだけが検査される（一覧は持たない）
types/geo-engine.d.ts           地図エンジンの契約の型: 両アダプタ共通のメンバー・片方だけのメンバー・
                                8 名前空間のファサード・能力表。js/geo-engine.js と js/cesium-engine.js が
                                これで注釈され、片方にだけ足したメソッドは型エラーになる
types/chronos.d.ts              window.IntMapTime（js/chronos.js）の公開形
types/globals.d.ts              検査対象が読む window の名前（js/src が公開するもの／それ以外が公開するもの
                                の 2 区分。前者は tests/global-surface-baseline.json に在ること）
types/im-host.d.ts              IM_HOST の宣言済み部分（名前と書き込み可否が check:surface の基準と一致すること）
playwright.config.js            hermetic なブラウザ試験（webServer=scripts/serve.mjs）
playwright.prod.config.js       実 URL に対する本番スモーク（webServer 無し・retry 3）
AGENTS.md                       毎セッション自動で読む恒久指示（作業の進め方・ワークフロー・確認要件・
                                報告要件・作業終了処理）。**Codex はそのまま読み、Claude Code は
                                CLAUDE.md の @AGENTS.md import から読む**。⚠ 32,768 バイトの天井
                                （Codex project_doc_max_bytes。npm run check:agents が測る）。
                                ⚠ 秘密情報を書いてはならない（このリポジトリは public）
CLAUDE.md                       Claude Code 固有の作法。AGENTS.md と .agents/rules/*.md を import し、
                                委譲の呼び方・preview ツール・ハーネスの worktree・権限だけを足す
CLAUDE.local.md                 同じ機構のローカル上書き。**追跡対象外**（.gitignore ＋ .git/info/exclude）。
                                公開できない資格情報だけを置く
CONSTITUTION.md                 標準指示（最優先のルール集）
Architecture.md                 本ファイル（現状仕様書）
DEV-NOTES.md                    開発記録への**固定の案内**（一覧は持たない。`node scripts/dev-notes.mjs --list` がその場で出す）
dev-notes/                      開発記録の本体——**1 エントリ＝1 ファイル**（`<日付>-<slug>.md`・旧 `R<N>.md`・旧索引 `legacy-index.md`）
DEV-NOTES-ARCHIVE.md            それ以前の全記録（古い順・追記しない）
PRODUCT.md                 Atlas の到達目標と実装状況の対応表
README.md                       公開向けの紹介（英語）
SECURITY.md                     脆弱性の報告方法と、公開値・秘密値の区別
LICENSE
koppen_mercator_*.png           ケッペン気候区分のベース画像（期間別）
koppen_mercator_*_4k.png        同・軽量版（携帯はこちらを使う。フル解像度は携帯で RAM 超過）
precip_mercator_1981-2010.png   年降水量の平年値（CHELSA V2.1 bio12）。_4k は軽量版
og-image.jpg / IntMap.Icon*.png OGP 画像とアイコン
TwemojiCountryFlags.woff2       国旗グリフ
_koppen_convert.py              ケッペン TIFF → PNG（データ前処理。実行時には不要）
_precip_convert.py              CHELSA → メルカトル PNG（同上）
_precip_years_convert.py        GPCC → 年別 PNG（同上）
```

### 3.2 `css/` / `src/` / `fonts/`

```
css/
  intmap.css                        アプリのスタイルシート全体。重なり順は :root の層（`--z-inset` … `--z-system`）で名づけ、
                                    z-index はすべてそれを読む（台帳は scripts/z-layers.mjs）
  pages.css                         読み物2ページ（science.html / sources.html）のスタイル
  landing.css                       紹介・授業ページ（about / teachers と ja/）のスタイル。pages.css の配色の上に載る
  org-pages.css                     組織向けページ・相談フォーム・支援のページのスタイル（landing.css の上に載る）
  admin-inquiries.css               相談のコンソール admin-inquiries.html のスタイル（admin.html と同じトークン）
  admin-corrections.css             誤り報告のコンソールが admin-inquiries.css の上に足すもの（地図・点の色・歴史の確認欄）
  history-pages.css                 歴史地図の入口ページ（ビルドが書く history/・ja/history/）のスタイル。landing.css の上に載る
  fonts.css                         同梱フォントの @font-face
src/
  main.js                           ページの入口（まだ import の辺を持たない副作用モジュールを並べる。理由は --entry が言う）
  vendor.js                         npm 依存を従来と同じグローバル名で再公開し、Supabase クライアントを作る。
                                    maplibre-gl 6 は namespace で取り、ビルドが entry チャンクとして出す worker の
                                    URL（`virtual:maplibre-gl-worker-url`・vite.config.js）を最初の Map より前に
                                    `setWorkerUrl` で渡す
  locale-boot.js                    import.meta.glob('../js/locales/ui.*.js') で言語をディレクトリから読む（lazy）
  sat-worker.js / sat-worker-client.js      衛星画像（Esri World Imagery）のタイルの取得・プレースホルダの祖先切り抜き・@2x 合成・
                                    デコードをワーカーで回す。`warm` はカメラの行き先のタイルのバイトを先に取る（map-motion）
  tsunami-worker.js / tsunami-worker-client.js  津波の伝播計算をワーカーで回す
  aviation-worker.js / aviation-worker-client.js  ライブ航空機の在庫（デコード・格納・時効・フィルタ・GPU バッファの pack）をワーカーで回す
  radiation-worker.js / radiation-worker-client.js  放射性プルームのラグランジュ solve をワーカーで回す（物理は js/radiation-model.js・worker が無ければページ側が少ない粒子で解き、run がそう名乗る）
  dem-worker.js / dem-worker-client.js  標高タイル（terrarium）の取得・画像デコード・メートルへの変換をワーカーで回す（変換は js/dem-decode.js・worker が無ければ js/map-readout.js が同じ変換をページで行う）
  satellite-wasm-stub.js            satellite.js の wasm 経路を使わないためのスタブ
  supabase-unbundled-stub.js        Supabase の Storage / Functions クライアントを束に入れないためのスタブ（触れると投げる）
fonts/                              Inter（サブセット woff2 ＋ MapLibre 用 pbf グリフ）と Pretendard
```

### 3.3 `js/` — 中核

```
app-body.js                       アプリ本体（392 KB・最大のファイル）。状態宣言・ブート・地図構築・
                                  DOM 配線・map.on() ハンドラ・IntMapOS・セッション永続化・IM_HOST。
                                  ⚠ 新規機能はここに足さない。§3.13 の手順で別ファイルへ
geo-engine.js                     レンダラの継ぎ目そのもの window.IntMapGeoEngine（178 KB）。MapLibre の内部に
                                  触れる口は `_cam`（Map が合成する Camera）と `_tr`（その transform）の 2 つだけ
camera-math.js                    ↳ カメラ幾何。メルカトル投影・カメラから見た「目」の位置・
                                  飽和するピッチ・球で見上げたときのズーム下限。引数を取り数を返す
                                  だけ（状態も、レンダラの名前も持たない。transform は引数で受け取り、
                                  map から探しに行かない）。⚠ `gGuard` だけは
                                  レンダラに直接訊くので geo-engine.js に残り、`guard` として渡る
geo-command-log.js                ↳ レンダラ命令の集計と比較。attempted / sent / same / absent と、
                                  「同じ値をもう一度送るか」の判定。既定では数えない（?cmdlog=1）
glyph-store.js                    ↳ この端末が自分の書体で描いた地名グリフ（SDF）を IndexedDB に 1 日保持する。
                                  読み・書きは 1 タスク 1 トランザクション。保存先が無ければ何もしない
click-ownership.js                ↳ クリック登録と排他的所有権の台帳。adapter/handlerを弱参照し、
                                  背景fallbackと地物のownerを区別する。レンダラや地名IDには依存しない
runtime.js                        1つのフレームループ・1つのタイマー・1つのライフサイクル
board.js                          **操作できるボード**（遅延・`IntMapBoard`）— 宣言（表・グラフ・フィルタ・地図・根拠・パラメータ）から DOM を組み、1 つの状態で連動。保存は IndexedDB `intmap-board`
board-spec.js                     ボード宣言の検査（列の実在・出典必須・Artifact の節への対応）。純関数
board-state.js                    ボードの共有状態（選択・フィルタ・パラメータ）。純関数
board-edit.js                     ボードの表の編集の規則（値の型解釈・列を使う部品の特定と改名の伝播・開いた時点との差分・Atlas へ渡す差分文・データ層の拒否理由の言い換え）。純関数
board-link.js                     ボードと**本物の地図・マスタークロック**の双方向の連動（選択のハイライトと地図クリック・Chronos と時間窓）。エンジンと時計は注入
ui-text-rules.js                  画面宣言の文字列に課す 2 つの拒否（URL・タグ）の唯一の写し。ui.compose と board.compose の両仕様が共有する。純関数
bus.js                            IntMap 自身の window イベントの**宣言表**（名前・意味・payload・発行元・
                                  未移行のファイルと理由）と `emit` / `on` / `once`。配信は
                                  `window.dispatchEvent` のままで、宣言に無い名前は開発時に例外・本番は警告
lazy-modules.js                   押されてから取りに行くモジュール window.IntMapLazy。⚠ 指定子はすべてリテラル
engine-select.js                  このセッションがどのエンジンで走るかを DOMContentLoaded 前に決める
cesium-engine.js                  第2エンジン——同じ契約の裏で動く CesiumJS
cesium-style.js                   style 言語の解釈器（式・フィルタ・色）。純粋なので Node から検証できる
cesium-layers.js                  Cesium のプロバイダとレイヤー描画
cesium-vector-tiles.js            第2エンジンのベクタタイル
plateau-cities.js                 PLATEAU 3D 都市モデルの登録（data/plateau-cities.json）の読み込み・視界近傍の選択・URL と都市別ジオイド補正。エンジンの tiles3d 能力が読む
geoid.js                         EGM2008 ジオイド高 N（楕円体高と海抜の差）を世界のどこでも返す。0.5° 格子（data/geoid-egm2008.bin.gz・scripts/build-geoid-grid.mjs が導出）の双一次補間。日本の外の 3D 建物タイルセットを地面に合わせる
world-3d-sources.js              日本の PLATEAU 以外の 3D 建物タイルセット（3D BAG・Re:Earth Buildings）の登録・視界近傍の選択・上位データの範囲を下位から抜く箱。ライセンスと信頼性の根拠を行ごとに持つ
building-attrs.js                選んだ 3D 建物の属性を、PLATEAU・3D BAG・Re:Earth Buildings それぞれの実タイルで確かめた名前から、高さ・用途・建築年・階数・住所・出典の一覧にする（データが述べない欄は行を作らず、全属性はそのまま残す）。
building-info.js                 建物を選んだとき開くカード（DOM テキストのみ・スマホは上から下がるカード・Esc で閉じて着色を戻す）。3D 都市モデルのレイヤーを入れたとき遅延で読む。
maplibre-object-witness.js       MapLibre の feature state で地物 ID だけを一時的に消し、同じ描画フレームでの比較を可能にする。
render-witness.js                「描いた」が画面に届いたかの観測器（render.witness）。描画エンジンが持つ面について、不透明度 0・ズーム範囲外・画面外・描画エラー・別レイヤーの被覆を、層を消した 1 フレームと出した 1 フレームの画素比較まで含めて答える。分からないことは失敗にしない。
render-plan.js                     描画方法の選択（候補を良い順に並べ、エンジンの能力で最初に実行できるものを選ぶ。純粋）。geo-engine の `plan()` と PLATEAU レイヤーが使う
tileset-budget.js                  3D Tiles のメモリ・詳細度の予算を端末（メモリ・コア数・省データ・携帯）から決める。cesium-engine の addTileset／_governTilesets が使う
cesium-input.js                   Cesium のカメラを MapLibre のジェスチャで動かす
i18n.js                           window.IntMapI18N — キー付き UI 表の組み立て
i18n-late.js                      後から足す翻訳と、ティッカー自身の設定パネル
lang-registry.js                  言語の唯一のリスト window.IntMapLang（code / label / html / alias と pick）。設定の言語欄 #setting-lang の選択肢を書く
lang-switch.js                    言語変更は「待てるイベント」——文字列が届く前に描き直さない。locale の取得失敗を理由つきで読者に言う
locales/_langs.js                 生成物。読み物2ページ用の言語コード一覧（scripts/i18n-langs.mjs が書く）
locales/ui.<code>.js              1言語＝1ファイルの UI 文字列表（9言語）。起動時に読むのは en だけ、他は言語ごとの遅延チャンク
locales/pages.<code>.js           読み物2ページの文字列表（9言語）
page-i18n.js                      読み物2ページの言語機械 window.IntMapPageI18N
sources-list.js                   sources.html の出典レジストリ（生成された一覧）
```

### 3.4 `js/` — 地図の表面

```
map-ui.js                         地図の周りの UI（レイヤーレジストリ／レイヤーサイドバー／ティッカー／
                                  レイヤープリセット／ラベルのポップアップ／ファイル取り込みの UI／共有ハッシュ）。
                                  取り込みレイヤーの**属性による着色**もここ（#R738。`GeoJSONUpload.style` /
                                  `styleOf` / `classify` / `find` / `link`——分類器は純粋で「数か」の判定は
                                  `IntMapData` から渡してもらい、凡例と地図の塗りは同じ 1 つの `legend` から
                                  作る）。⚠ データセットとして**登録できなかったことも読者に述べる**
embed-mode.js                     **埋め込み表示**（`?embed=1`・`&interactive=0` で静止画）。共有リンクに 1 つ足しただけの
                                  文法（`embedFlags`）・URL の組み立て（`embedUrl` / `appUrl`）・枠の大きさ（`EMBED_SIZES`・
                                  `EMBED_PX`・`frameSize`）・`<iframe>` コード（`iframeCode`。符号化は IntMapSafe）。埋め込みの
                                  ときだけ `<html data-embed>` を立て、読み取り専用の門（読者の click・change・キーを地図内で止める）
                                  と上端右の帯（時計の瞬間・「IntMap で開く」）を作る。リンクの題と一言の帯 #im-caption は
                                  残す一覧にある（帯そのものは map-ui.js の share）。window グローバルを持たない
                                  ——共有パネル・Atlas の `share`・`js/atlas-loader.js` が名前で import する。
                                  埋め込みが枠に入っているときは**ホスト API の枠の側**（`commandHash`——命令を共有リンクの断片 1 つに
                                  して、貼ったリンクと同じ hashchange の経路で適用する。履歴は増やさない）
embed-client.js                   **埋め込み API のホストの側**と約束事（`PROTOCOL`・`mount`）。他サイトが URL で import するので
                                  何も import せず、vite が dist/ にそのまま写す。embed-mode.js が PROTOCOL を import する
admin-stats.js                    **行政区分の人口——日付・方式・単位の存続期間つき**。`data/admin-stats.json.gz`（`scripts/build-admin-stats.mjs` が Wikidata から作る）を
                                  読み、`table`（年の指定・許容年・方式と年の混在の申告）、`valueAt`、`definitionAt`（存続期間の外は拒否＝歴史結合の番人）、
                                  `boundaries`（第 1 級境界に ISO 3166-2 で結ぶ）。DOM もグローバルも持たない。Atlas `geo.regionStat` の中身
geo-similar.js                    **地域の特徴ベクトルによる類似検索**（Spatial Embeddings 第 1 スライス）。OSM の建物・道路・施設・水辺の種類別の密度を
                                  比べる集合の中で標準化し cosine で並べ、何が効いたか（特徴ごとの寄与）を返す。純粋で node で評価できる。
                                  `signal:'embedding'` は同じ区画の取り方（`planCells`）で AlphaEarth の埋め込みの cosine で並べる（`findSimilarEmbedding`）
imagery-change.js                 **画像から分かる変化の純粋な核** — 2 時点を同じ格子で比べる（光学の指数・SAR の dB・土地被覆の遷移・
                                  AlphaEarth 埋め込みの距離）。閾値は差の分布（中央値 ± k·σ）から決め、使えない画素（SCL の雲・影）は差に入れず、
                                  `evidenceOf` が根拠（画像 id・撮影日・出典・手順・使えた画素・制約）を 1 つの形で返す。ネットワークも DOM も持たない
imagery-change-io.js              **画像の探索と読み出し**（Sentinel-2：Earth Search／Sentinel-1 RTC・年次土地被覆：Planetary Computer の匿名 SAS／
                                  AlphaEarth：Source Cooperative の COG と、約 800 MB の索引をバイト範囲の二分探索で読む `aefLocate`）。
                                  同じ撮影の隣接タイルを除き、時系列順と出来事の境界日を満たす組を実画素で評価する。
                                  js/gis-cog.js の `readWindow` を注入して同じ格子に読む。夜間光は匿名の数値の供給元が確認できず含めない
imagery-change-atlas.js           Atlas の `geo.imageChange` と `geo.similar` の埋め込み版の本体（Atlas の chunk に遅延）。場所の解決・回答の組み立て・
                                  結果のラスタをデータセットとして登録する
geo-ml.js                         **地理空間 ML の一連作業**（純粋・node で評価できる）。複数年の変化（撮影日が観測の画像だけから 画素ごとの型・速さ・向き・時期。
                                  Theil–Sen・Mann–Kendall・段差の帰無は simulate）・地域の意味分類（OSM 密度の原型／利用者の正解から学ぶ）・
                                  変化の解釈（場所と時期の一致。原因とは言わない）・予測モデル（特徴量づくり→ ridge と木→ 空間ブロック/時間の評価→ 分割共形の区間）
geo-ml-run.js                     geo-ml.js を GIS のデータセット（IntMapData）に結ぶ薄い層。読み出し・結果のデータセット登録・根拠（evidence）
specialist-models.js              **外部の専門モデルを探して・入力を作り・実行し・限界つきで返す**。登録（MODELS）が「何が実行できて何が未接続か」の唯一の一覧。GloFAS 洪水（Open-Meteo Flood API）と
                                  CAMS 大気質（Open-Meteo Air Quality API）を接続済み。ネットは注入で node で評価できる
geo-import.js                     落とされたファイルを FeatureCollection にする（GeoJSON / KML / KMZ / GPX /
                                  CSV・TSV / WKT / GTFS Schedule ZIP）。⚠ **拡張子の一覧を持たない**——容器（zip・gzip・文字
                                  コード）は `js/atlas-attach.js` の `ATL_FILE` に訊き（写さず共有）、文法は
                                  decoder レジストリが中身を見て名乗る。CSV の緯度経度列は「値が帯に入るか」
                                  で**拒否**し、「列名・半球記号・±90 を超える値」で**選ぶ**——根拠が無ければ
                                  推測せず拒む。拒否は**コード**で返し、9 言語の文面は `js/map-ui.js` が持つ。
                                  #R738 で **Shapefile**（`js/gis-shapefile.js`）と **GeoPackage**
                                  （`js/gis-geopackage.js`）を動的 import で読むようになり、**座標列を特定
                                  できない見出しつきの表**は拒まずに `format:'table'`（`geometry:null` の行）
                                  として返す——地域コードで結合する側の入力になる。
                                  遅延読み込み（起動時のバンドルには入らない）
geo-import-gtfs.js                GTFS Schedule ZIP の構成を識別し、対象便の停車順・運行日・公表形状を GIS の地物にする
gis-semantics.js                  **データの意味の層** `window.IntMapGisSemantics`（gis-semantic-layer）—
                                  「この列は現実で何を意味し、何と比べてよいか」。facet は scope（行が何の測定か）・
                                  basis（数えた境界: 現在／当時）・time（observed / target / published / acquired と、
                                  登録簿の検証済み `valid`）・granularity・aggregation・keys・terms・constraints。
                                  各 facet は `stated` / `derived` / `unstated` のどれかで、**述べていないことは推測で
                                  埋めない**。読み取れるもの（buffer の半径・格子の大きさ・系譜を通した basis・
                                  governance の条件・列型付けの「コードに見える」証拠）は導出し、手書きの一覧は持たない。
                                  `declare` / `describe` / `check`（実行前の警告）/ `comparable`。⚠ **警告であって拒否
                                  ではない**ので結果は変わらず kernel ではない（`strict:true` は呼び手の選択）。
gis-shapefile.js                  **Shapefile の読み手** `window.IntMapGisShapefile`（#R738）—
                                  `.shp` / `.dbf` / `.prj` / `.cpg` を**組で**読む（`read(entries)` /
                                  `group` / `refusals`）。⚠ **復号器であって、登録もしなければ再投影も
                                  しない**——`.prj` の WKT をそのまま返し、変換規則は `js/gis-crs.js` に
                                  1 つだけある（`.prj` が `define()` の最初の呼び出し元になった）。
                                  `sourceCrs` は WKT 自身の AUTHORITY だけで、**4326 を推測で名乗らない**。
                                  標高は座標の中ではなく並行配列 `_z` で運ぶ。拒否は文でなくコード。
                                  `js/geo-import.js` が動的 import する
gis-pmtiles.js                    **PMTiles（v3・ベクタ）の読み手**（モジュール。window には載せない）—
                                  `sniff` / `open` / `readBytes` / `readSource` / `readUrl` / `refusals`。依存なし。
                                  ヘッダ・root/leaf ディレクトリ・Hilbert タイル ID・MVT をバイト範囲の供給の上で読み、
                                  窓に掛かるタイルだけを取る。`js/geo-import.js` が動的 import する
gis-geopackage.js                 **GeoPackage の読み手** `window.IntMapGisGeopackage`（#R738）—
                                  `sniff` / `tables` / `read` / `refusals`。⚠ **依存を 1 つも足していない**
                                  ——SQLite の公開されたファイル形式（b-tree・varint・serial type・
                                  オーバーフローページ）を**読み取り専用で**歩き、その上に GPKG の目録
                                  （`gpkg_contents` / `gpkg_spatial_ref_sys`）と WKB を読む。SQL engine でも
                                  投影器でも型づけ器でもなく、読めないもの（WAL・UTF-16・目録なし・
                                  タイル表・表が複数）は**名前を付けて拒む**。
                                  `js/geo-import.js` が動的 import する
gis-core.js                       **GIS 中核の 1 つの扉**（#R729）— 下の 10 本をまとめて起動する
                                  `window.IntMapGis`。データセットを地図に描く `draw()` もここ
                                  （`window.GeoJSONUpload.add` を通す＝地図に載せる道を 2 本作らない）。
                                  遅延読み込み `gisCore`。正本 `docs/GIS-CORE.md`
gis-runtime.js                    **GIS の組み立て**（#R783）— `makeGisRuntime(deps)` が、ブラウザ入口と
                                  **同じ `mount()`** で 16 のカーネルを載せる。`externals` を渡せば閉じた集合
                                  （渡していないものは scope に在っても使わない）、渡さなければ生きた scope。
                                  ⚠ **Atlas 用 GIS と外部 AI 用 GIS を別に作らないための 1 か所**。
                                  `js/gis-core.js` がこれを名前で読んで再公開する。
                                  #R819 で 1 枠ではなく**名前を持った実行コンテキストの表**になった——
                                  `mount(scope, HOST, CONTEXT)` / `contexts()`（`ambient` は測って答える） /
                                  `release(ctx)`（**この組が置いたものだけ**を同一性で確かめて外す。一覧は
                                  `mount()` が照合したものそのもの）。⚠ **`scope-conflict` は緩めていない**
                                  ——カーネルが裸の global で互いを解決する以上、1 realm に 2 組は今も拒む
                                  （変わったのは拒否が終身でなくなったことと、持ち主を言うこと）。
                                  2 つ目は**2 つ目の realm**に住む: `workerSource` / `serve` / `attach`
gis-datasets.js                   **データセットのレジストリ** `window.IntMapData` — 取り込み・内蔵・
                                  **処理の出力**を同じ 1 つの形で持つ。列の型は**値を測って**決める
                                  （列名で決めない。⚠ #R735 以降**先頭ゼロのセルは符号**＝`text`）。
                                  `provenance` は札ではなく**再実行できるレシピ**。#R735 で payload が
                                  2 種類になった（`kind:'vector'` の `features()` と `kind:'raster'` の
                                  `read()`）ほか、`time` が契約に入った——**宣言は実データで検証**し、
                                  成り立たないものは `timeRefused` で名前を付けて拒む。
                                  #R738 で**値の編集と取り消し**（`editValues` / `addField` /
                                  `removeField` / `renameField` / `undo` / `redo` / `history`——
                                  取り消しは snapshot ではなく**逆操作**で、処理の出力・格子・`stale` な
                                  記録は編集できない）・読者による**列の型と単位の宣言** `declareField`
                                  （⚠ 型は実データで検証する）・**幾何を持つ地物の件数** `withGeometry`
                                  （宣言ではなく測定。`count` との差が、描くもののない行の数）。
                                  #R819 で列が**何の量か**も宣言できるようになった（`quantity`＝kind / space /
                                  time / period / unit / denominator と、その**著者**）——格子の列はそのバンドなので、
                                  バンドの宣言は `fields[]` にも同じ値・同じ著者で載る。⚠ 読めない宣言は入口で
                                  拒まず `quantityRefused` として列に付く（判定できないビルドで「読めない」と
                                  答えないため）。⚠ **「この文字列は数か」は 1 つの factory**
                                  （`numberRuleFactory()`）で、別スレッドへは組み上がった object ではなく
                                  **factory を**渡す（自由名を呼び出しフレームに残さない）
gis-geometry.js                   **幾何カーネル** `window.IntMapGisGeometry`（#R732）— boolean 演算
                                  （union / intersection / difference / dissolve）・**任意形状の buffer**
                                  （測地円盤との Minkowski 和）・述語（intersects / contains / within /
                                  disjoint）・**形そのものからの最短測地距離**。sweep-line
                                  `polygon-clipping`（**既存の依存**）は**動的 import**——⚠ ただし実測では
                                  `geo-<hash>.js` が `main` から静的に参照され `modulepreload` されるので、
                                  **バイトは起動時に届いている**（#R734 本番・#R745 再測。Architecture.md）。
                                  経度は継ぎ目でほどいて揃え、結果を [-180,180] に戻す——拒むのは
                                  **世界を巻く環だけ**
                                  #R819 で算術が**自己完結した 1 つの factory**（`geomKernel(deps, call)`）に
                                  包まれ、借りているもの（sweep line・測地）は外に残って引数で入る
                                  ——**同じバイトが別スレッドでも答える**。運べない演算はそう答え
                                  （`clipper-unavailable` / `geodesy-unavailable`）、運べる一覧は
                                  **deps 無しで建てたカーネル自身**に訊く。そして 4 段目が入った——
                                  `coverage()` が**データセット全体の位相**（重なり・隙間・未被覆・合っていない
                                  共有境界）を**幾何として**返す。⚠ **条件は呼び出し元が述べる**
                                  （`forbid` / `report` / `allow`）——重なりは自動的に誤りではない。
                                  ⚠ **修復は提供しない**（隙間をどちらの隣に飲ませるかはデータについての主張）。
                                  ⚠ 両端がつままれた薄片は `gaps` では出ず `edges` で出るので、
                                  「`gaps: 0` ＝隙間なし」ではない。
gis-crs.js                        **座標変換** `window.IntMapGisCrs`（#R732）— `proj4` を**動的 import で
                                  遅延**。⚠ **EPSG の一覧を持たない**——定義は ① proj4 自身が知るもの
                                  ② UTM の算術（326NN／327NN）③ 読者が `define()` で渡した WKT・proj
                                  文字列、の 3 つの規則だけ。それ以外は `crs-unknown` で拒む。
                                  `looksProjected()` は「度ではありえない座標」を**測る**
gis-raster.js                     **数値ラスターのカーネル** `window.IntMapGisRaster`（#R735）—
                                  地点値（nearest / bilinear。⚠ **欠損を混ぜない**＝隅が欠けたら
                                  nearest に落ちて `partial` を添える）・**区域内集計**（平均は
                                  **面積重み付き**・値ごとの面積・被覆を `valueAreaKm2` で述べる）・
                                  条件による抽出・**同じ格子同士の差分**（格子が違えば
                                  `grid-mismatch` で拒み、黙って再標本化しない）。
                                  `fromSampler()` が既存の数値レイヤーを同じ契約に焼き込む。
                                  依存ゼロ（地球半径は `IntMapGeodesy`、内外判定は `IntMapGisGeometry`）。
                                  #R819 で footprint に**2 つの形**が入った（`sampleCellForms()`）——`box` は矩形で、
                                  その上の変換がアフィンのときだけ厳密。`ring` は footprint そのもので、入力画素
                                  1 枚ずつに切る。⚠ 集約・void の規則・地面の重み・`sum` の按分は**どちらも同じ 1 本**
gis-geotiff.js                    **GeoTIFF / COG の読み手** `window.IntMapGisGeotiff`（#R749）—
                                  依存を足さずに TIFF 6.0 を読む（`geotiff` npm を使わない。
                                  前例は `js/gis-geopackage.js`）。II/MM 両バイト順・strip と tile・
                                  無圧縮／LZW／Deflate（`DecompressionStream`）／PackBits・
                                  predictor 1 と 2・uint/int/float × 8〜64 bit。地理参照は
                                  ModelTiepoint+PixelScale と ModelTransformation の両方、CRS は
                                  GeoKey から。⚠ **扱えないものは名前を付けて断る**（BigTIFF・
                                  JPEG-in-TIFF・その他の圧縮は登録名つき・地理参照の無い TIFF …）。
                                  ⚠ **欠損は NaN**（`GDAL_NODATA` を含む。0 で埋めない）。
                                  `read(i)` は扉で、開いただけでは画素を展開しない
gis-ogcapi.js                     **URL の地物コレクション（OGC API – Features）を読む** `window.IntMapGisOgcApi`（`gis-atlas.js` が動的 import）—
gis-fetch.js                       **GIS 読み手の共通 fetch** — まず直接読み、`no-cors` の探りで「ホストは応答するが CORS が無い」と**証明された**ときだけ Edge Function `gis-fetch` 経由（1 MiB チャンク・メモリ→Cache API（1 日）で再利用。⚠ CDN の共有コピーは無い＝実測 `CF-Cache-Status: DYNAMIC`）、401/403/409 なら署名者（`gis-remote.js signHref`）で署名して 1 回だけ読み直す。中継の拒否は中継のものとして名指す。`gis-geotiff.js`・`gis-ogcapi.js`・`gis-remote.js` が静的 import
gis-pipeline.js                    **発見したデータが、どの段まで進んだか**の台帳（`discovered → access → fetched → inspected → dataset`）と、**中身を実際に見る**検査（空・全 nodata・窓の外・形が無い）。`analysis`（分析してよい）は**記録できず**、段から導出する（`ready` / `ready-partial` / `not-ready`）。失敗は理由の種類（login・needs-signing・unresponsive・upstream-error…）に分け、「観測できなかった（再試行可）」と「観測して無かった」と「あるが取る立場にない（迂回しない）」を混ぜない。窓が日付変更線をまたぐなら両側を分ける。`gis-remote.js` が動的 import（window へは出さない）。
gis-catalog-search.js              **データセットをその性質で探す**（純関数）— 内容（語の置き場所で重み）・場所・期間・**解像度（m）**・雲量・ライセンスを、**記録が述べたこと**だけで判定。述べていない項目は「不明」のまま残し（`strict` で落とす）、「述べている項目の数」（`stated`）は品質ではなく記録の率直さ。このセッションが持つデータセットも同じ一覧に入る。`gis-remote.js` が静的 import。
gis-http.js                        **遠隔読み込みが失敗した理由を、応答から読んで名指す**（CORS 不許可・サーバ自身の言葉・ログイン画面への転送）。`gis-geotiff.js` と `gis-ogcapi.js` が静的 import。
                                  `…/items?bbox&limit` を叩き（STAC の `…/search` も同じ形で、`datetime` を取り、各 asset を `asset:<key>` 列にする）、サーバ自身の `rel=next` をたどる。上限は発明しない（limit を述べなければ 1 ページ・
                                  続きは `next`）。`all` はサーバの「次が無い」という述べ方だけ。カーソルは同一オリジンの https だけ
gis-cog.js                        **URL の COG を窓ごとに読む** `window.IntMapGisCog`（`gis-atlas.js` が動的 import）—
                                  `gis-geotiff.js` の `readUrl`（HTTP Range）・`levelFor`・`readRegion` を呼ぶ唯一の
                                  入口。窓と解像度は呼び手が述べ、必要なタイルだけを取り、`coverage` を添えて
                                  格子の契約で返す。ファイルの CRS が何であれ窓を経緯度の格子で返す（投影座標系は窓を CRS へ運んで読む）
gis-remote.js                     **アプリの外のデータを探す** `window.IntMapGisRemote` — 世界のカタログ（STAC・OGC API – Features。
                                  `catalogs()` が登録簿）に「この場所・この期間を覆うと**述べている**コレクション」を訊く
                                  `discover()`／`inspect()`。**データは取らない**（読むのは `url:`／`ogc:`／`stac:` の入力で、
                                  `inspect()` はその ref を返す）。⚠ 完全性の 3 つの主張を混ぜない——供給元が全部返した（読む扉の
                                  `coverage`）／供給元が覆うと述べている（`evidence`）／世界の全部（`worldCompleteness` は常に
                                  `unproven`）。応答しなかったカタログは「無かった」ではない。ライセンスは述べられたまま、無ければ null。
                                  https 以外・認証情報つき・私的/ループバックの宛先は `url-not-public`
gis-overture.js                   **Overture Maps を窓で読む** `window.IntMapGisOverture` — 地図全体（places ~9 千万・buildings ~25 億・
                                  addresses・divisions・transportation・base）の GeoParquet を、**言われた窓のぶんだけ**読む。①STAC が述べる
                                  ファイルの範囲 ②Parquet フッターの row group 統計（`bbox` の最小・最大）で絞り、③`bbox` と条件の列だけ
                                  を走査して行番号を得、④当たった row group の残りの列を読む（hyparquet の動的 import＝別チャンク。DuckDB-WASM
                                  は ~30 MB の WASM と `wasm-unsafe-eval` が要るので採らない）。`release()`／`themes()`／`plan()`／`query()`／
                                  `acquire()`（結果を `window.IntMapData` のデータセットに＝次の手の入力）。⚠ リリースは**読む**（バケットは 60 日で
                                  消す）・ホストは Privacy §4 が名指すものだけ（`host-not-disclosed`）・ライセンスは**行が述べる値の集合**で、
                                  述べていなければ欄ごと無い・GERS ID は振り直されるので `worldNodes()` は元レコード（`sources[].record_id`）と
                                  リリースを履歴に残す（`world_graph_id_history`）。世界の全部であるとは**述べない**（`worldCompleteness:'unproven'`）
gis-export.js                     **データを外へ出す口** `window.IntMapGisExport`（#R756）—
                                  ベクタ → GeoJSON / CSV、ラスター → GeoTIFF（無圧縮・float32 と
                                  整数・多バンド）。⚠ **「書き出せた」は「読み直せた」ではない**
                                  ——3 形式とも、この製品自身の読み手（`js/geo-import.js` /
                                  `js/gis-geotiff.js`）で往復して一致することが完成条件
                                  （許容幅は 0。float32 は `Math.fround` そのもの）。
                                  ⚠ **ジオリファレンスを必ず書く**（画素が合っていても場所が
                                  違えば別のデータ）。⚠ **出典・ライセンス・取得時刻は値として**
                                  ファイルに入る（GeoJSON は `license`/`attribution`/`source` と
                                  `intmap.provenance`、GeoTIFF は 270/305/306/33432 と
                                  GDAL_METADATA）。**述べられていないものは書かない**。
                                  ⚠ **CSV は幾何をどう扱ったかを `stated` で述べる**（点は
                                  経度/緯度の列、面は WKT の列＋**読み直すと属性だけ**）。
                                  空のデータセットと収まらない整数は名前を付けて断る
gis-warp.js                       **格子の座標変換と再標本化** `window.IntMapGisWarp`（#R749）—
                                  GDAL の warp が担う役（座標系・解像度・範囲・再標本化・NoData を
                                  1 つの層で扱う）。`to4326` / `resample` / `align` / `methods`。
                                  ⚠ **`method` に既定が無い**——誰も名づけていない補間は、誰も
                                  出していない答え。⚠ **欠損の規則を写さない**（値はすべて
                                  `IntMapGisRaster.sample` が出す）。⚠ **分類の格子を bilinear で
                                  補間しない**（宣言されていれば `bilinear-on-categorical` で拒み、
                                  宣言が無ければ推測しない）。逆写像で走り、出力範囲は**周を歩いて**
                                  求める（投影された辺は度では曲線）。
                                  #R819 で**出力を丸ごと抱えない道**ができた——`opts.sink`（`begin`/`write`/`end`）へ
                                  **窓ごとに**書き出し、窓と幾何ブロックは同じ行数で予算を分け合う。予算の数はここに
                                  書かず `opts.budgetBytes` か扉の `budgetBytes()` に訊く。⚠ **予算は作業の上限では
                                  ない**——収まらない出力は拒まず `report.memory.overBudget` として述べる。
                                  ⚠ **外へ誤る箱はふるいであって面積ではない**ので `box` の超過を測って報告し、
                                  `footprint:'exact'` は**述べられた許容幅**つきの決定として輪郭を環で組む
                                  （辺は両隣で共有＝footprint が敷き詰まる）。行の緯度も近似なので重みの相対誤差の
                                  上界を報告し、`areaTolerance` を述べればそれが約束になる
gis-sources.js                    **供給元** `window.IntMapGisSources`（#R749）— 描画器から
                                  取り出すのではなく、**描画と分析が同じ供給元を読む**ための層。
                                  `list` / `features` / `region` / `acquire` / `declare`。
                                  ⚠ **すべての取得が `coverage` を持つ**
                                  （`completeness: all | partial | sample` ＋ 理由・求めた範囲・
                                  答えた範囲・件数・時点・解像度）。⚠ **`all` は推測から届かない**
                                  ——測れないものは `partial` と理由を述べる（「知らない」を
                                  「全部だ」の代わりにしない）。宣言できるのは供給元自身だけで、
                                  今日それを述べているのは**取り込んだファイル**（`js/map-ui.js`）。
                                  #R819 で**取得の実行計画**が入った——`plan(id,req)` が何も取らずに「どの条件が
                                  上流で効き、どれが後段に回るか」を述べ、`acquirePlanned()` が実行する。後段が
                                  在るなら前段は**窓を取り切る**（cursor で送り、無ければ窓を四分木で割り、端に
                                  届かなければ `plan-unsatisfiable`）。⚠ **上限で切れた頁を濾したものは答えでは
                                  ない**。後段のフィルタは走らせず `kind:'staged'` で返す（比較の正本は
                                  `js/gis-ops.js`）。⚠ **どちらの道が答えたかを必ず述べる**(`coverage.answeredBy`)。
                                  ⚠ `analysis:true` は「この取得は測定である」という陳述で、母集団がカメラで
                                  決まる答えを `renderer-view-dependent` で断る。⚠ **能力は申告と実測の両方**
                                  （`capabilitiesOf` / `measureCapabilities` / `auditCapabilities`。申告は登録と
                                  宣言から導き、一覧を持たない。3 値のままで `null` を `false` に畳まない）
gis-index.js                      **空間索引** `window.IntMapGisIndex`（#R735）— 一様格子。
                                  **セルの大きさをデータから導く**（定数で決め打ちしない）。
                                  ⚠ 不変条件は**偽陰性ゼロ**——子午線をまたぐ箱・世界を覆う箱・
                                  箱を持たないものは `always` に入れ、その件数は `stats().oversize`
                                  で外から見える。実測 40,000×1,000 で 756 ms → 82 ms。
                                  #R819 で**種別が 2 つ**になった（`grid` ＝一様格子・`tiered` ＝セルを倍々にした
                                  階層）。⚠ **既定は今も `grid`** で候補の集合も順序も動いていない。`kind:'auto'` は
                                  建てる前に「一様格子なら `always` に入る割合」を数えて選ぶ（手で「大きい図形が
                                  多い」と書かない）。⚠ **「索引が在る」は「どの計算を省けたか」ではない**ので
                                  `stats()` が仕事を述べる（build/query の時間・候補・**実際に幾何を見た数**・
                                  索引無しなら見たはずの数・その比・抱えている構造）。⚠ **数える場所は 1 つ**
                                  ——呼び出し元の厳密な判定は `queryEach(…,{test})` として渡され、写されない
gis-voronoi.js                    **球面の最寄り圏** `window.IntMapGisVoronoi` — `voronoi` op の算術。
                                  近傍は 3 次元凸包（＝球面 Delaunay）から、セルは**真の位置**の二等分面で
                                  8 つの八分円を切り出す（極は片の角・日付変更線をまたぐ片は無い）。
                                  共円の地点は凸包だけをずらした位置で建て、候補に 2 環近傍を足す。
                                  境界の描画と「いちばん遠い場所」の探索の許容は球と WGS-84 の差
                                  （`docs/GIS-CORE.md` §2.4.1 の 0.56 %）で、つまみではない（§2.9）
gis-network.js                    **つながりとしての網** `window.IntMapGisNetwork` — `network` / `networkDisrupt` op の算術。
                                  線をグラフに読み（端点／頂点・`snapKm`）、媒介・調和近接・最大フロー／最小カット・
                                  k 本の代替経路・障害時の無傷との差を測る。反復は時間で譲る。
gis-recovery.js                   **GIS 成果の版保存** — 通常ベクター、分割ベクター、ラスターを暗号化した部品に分け、全部品の保存後に版を確定する。
gis-packed.js                     **幾何の圧縮表現とチャンクストア**（gis-scale）— 入力の数千倍になる
                                  結果（100 万点の buffer）を、ヒープに載せずに持つための部品。
                                  幾何を Float64Array へ平らに並べ（unpack で 1 バイトも違わず戻る）、
                                  結果を入力の順のチャンクとして持つ。閾値と、その観測は同じ file の末尾
                                  （`docs/GIS-CORE.md` §6「100 万件」）
cap-bridge.js                     **能力ブリッジ**（Programmatic Tool Calling）— AI が書いたプログラムが能力表の能力を
                                  ポート越しに何百回でも直接呼び、途中の結果は実行環境に置いて最後だけ Atlas に返す、
                                  言語に依らない契約（JSON over MessagePort）。呼びは `makeExecute` と同じ道を通る
                                  （スキーマ・確認・直列化はそのまま）。足すのは、能力の性質（read/state/persist/external）
                                  による許可・同じ呼びの二度目を `alreadyDone` で答える記録・最後の柵（呼び数/期限/取消）・
                                  外部文章の汚染の伝播。接続点と #1272 との関係は `dev-notes/2026-11-20-cap-bridge.md`
                                  `dataset` kind（読み取り専用）・呼びの履歴 `calls()`・`forbid`。Python との接続は
                                  `dev-notes/2026-11-20-ptc-python-bridge.md`（`compute.run` の `grants`）
gis-engine-domain.js              **平面のエンジンが同じ答えを返す入力の範囲**（日付変更線・極を含まない）。
                                  DuckDB Spatial との全ペア比較の結果から（`docs/GIS-CORE.md` §6）。
gis-worker.js                     **Worker の束ね役** `window.IntMapGisWorker`（#R752）— 重い算術を
                                  main thread の外で走らせる。⚠ **`js/gis-ops.js` の yield の代わり
                                  ではなく隣**——あちらが足すのは応答性、これが足すのは**並列性**
                                  （`docs/GIS-CORE.md` §6 がその 2 つを分けて述べている）。運べるのは
                                  **純粋な算術だけ**（`window` も DOM も無い側で評価されるので、仕事は
                                  外側の変数を掴めない——掴んでいたら `job-not-self-contained` で名指す）。
                                  ⚠ **中止は `terminate()` まで届く**（同期ループの上の中止ボタンは
                                  効かない、という実測への答え）。並列度の上限は core ではなく**メモリ**
                                  から決めた数で、根拠は定数の隣にある。⚠ `available()`（能力）と
                                  `probe()`（実測）は別の問い——CSP が `blob:` を拒むことは throw では
                                  なく error イベントで出るので、同期では答えられない。
                                  #R819 で**幾何の運び口**が入った（`geometry.op` / `provideGeometry` /
                                  `geometryOps` / `geometryReady`）——この file は幾何を 1 つも持たず、演算は
                                  置かれたものを名前で引き、**語彙は登録そのもの**。⚠ **単一の巨大な図形の中止は
                                  `terminate`**（分割できない 1 回の呼びの中に中断してよい点は無い）で、それが
                                  届くかは `status().stopReachesRunningWork` が述べる。⚠ **途中まで書いた消費者は
                                  そう述べる**（`runBlocks` の `partial` は「使ってよい半分」ではなく、捨てるか
                                  作り直す量の測定）
gis-units.js                      **量の単位** `window.IntMapGisUnits`（#R774）— 「この 2 つは
                                  足し引きできるか。できるなら換算は何か」1 問だけに答える。
                                  `parse` / `compare` / `convert` / `unitOfExpr`。表は **SI の定義値の原子**
                                  だけで、`mm/h` や `kg/m^2` は並べずに**解析**する（`m2`・`m²`・`m^2` は同じ）。
                                  ⚠ **綴りが読めなければ「わからない」であって「同じ」ではない**——
                                  異なる読めない綴りどうしは拒まれる。⚠ **沈黙は不一致ではない**
                                  （単位を述べていない格子は今までどおり引ける）。°C・°F は
                                  オフセットを持つので、**読みの換算と差の換算が別**
data-governance.js                **この数字はどこから来たか** `window.IntMapDataGovernance`（#729）
                                  — 出自・権利・鮮度・測定の**唯一の語彙**。`SPELLINGS`（`licence` と
                                  `license` が 1 つの事実であると述べる 1 か所）/ `FACETS` / `REASONS` /
                                  `read` / `freshness` / `attribution` / `account` / `measureQuality`。
                                  ⚠ **値を 1 つも持たない**——出典の表はここに無く、述べるのは述べる者
                                  （束自身のバイト・builder 自身の `GOVERNANCE`・レイヤー登録の `rights`）。
                                  ⚠ **表示文は値から導出する。逆はしない**（`js/map-ui.js` の
                                  `measure`→`text` と同じ向き）。⚠ **`unknown` は弱い `stale` ではない**
                                  ——「宣言された周期より古い」と「測る物差しが無い」は別の答えで、
                                  直し方も別。DOM も fetch も要さないので `scripts/data-governance.mjs`
                                  が Node でそのまま読む。正本 `docs/DATA-GOVERNANCE.md`
gis-expr.js                       **式の解釈器** `window.IntMapGisExpr`（#R738）— 計算列のための
                                  小さな言語。`parse` / `evaluate` / `compile` / `functions` / `refusals`。
                                  ⚠ **読者が打った文字列がコードにならない**——`eval` も `new Function` も
                                  使わず、手書きのトークナイザと再帰下降パーサだけ。**空欄は 0 ではなく
                                  伝播**し（0 として数えたい読者は `coalesce` と自分で書く）、**先頭ゼロの
                                  セルは数にならない**——その判定は持たずに `IntMapData.asNumber` に訊く
                                  （2 つ目の型づけを作らない。渡されなければ `expr-no-number-rule` で拒む）。
                                  関数の一覧は `FUNCS` 1 つで、`functions()` は写しではなく同じ表。
                                  #R819 で評価器が**自己完結した factory**（`exprKernel()`）になり、`window` も
                                  module scope も掴まない——**同じバイトが別スレッドでも答える**（ジョブ
                                  `expr.rows` は行の配列でも等長の面の組でも受ける）。⚠ **数値規則は写さずに
                                  渡す**（規則の無い扉はジョブが作られる前に `expr-no-number-rule`）。
                                  ⚠ **運べるかは木を queue する前に訊く**（`portable(ast)`）
                                  ⚠ Python を走らせる経路は**ここではない**——`compute-sandbox.js`（別 Worker）
compute-sandbox.js                **Python の隔離実行** `window.IntMapCompute`（compute-sandbox）— Atlas が書いた
                                  Python を Pyodide で走らせ、結果を新しいデータセットにする。**1 回の実行に
                                  1 つの Worker**（前の実行の状態を持ち越さない）。Pyodide は同梱せず jsDelivr の
                                  版固定パスから取り、**全ファイルをハッシュで検証**（核の 5 ファイルは SRI、
                                  パッケージは検証済みの lock の sha256）してから `blob:` で実行——CSP に新しい
                                  host を足さない。コードが走る前に Worker の realm から **origin の保存領域・
                                  ほかのネットワーク・入れ子の Worker・実行時のコード生成**を取り除き、閉じられ
                                  なければ何も走らせない。失敗は観測された失敗（例外・出力の拒否）と観測できな
                                  かったこと（`timeout`・`runtime-unavailable`）を分けて返す。出力の
                                  provenance は `{kind:'compute', code, codeSha256, inputs, output, runtime}`
gis-atlas.js                      **GIS 層が自分で持つ Atlas の扉** `window.IntMapGis.atlas`
                                  （#R743）— `catalogue()` は `ops.ops()` **そのもの**で、op を
                                  1 本足せばその日のうちに Atlas にも出る（手書きの一覧を作らない）。
                                  入力は登録済みデータセットの id・題名・`layer:<id>`（地図のレイヤー）
                                  で、解決できないときは**何が在るかを添えて**断る。出力は登録された
                                  データセットの id ＝ **次の処理の入力**。描画は別の能力
                                  （`map.drawDataset`）——「訊かれたときだけ描く」ものは
                                  「地図に書き込む」と宣言できない（観測器が `not_rendered` と言う）
gis-layers.js                     **地図のレイヤーを GIS のデータセットにする橋**
                                  `window.IntMapGisLayers`（#R732）— `sources()` は一覧を持たず
                                  **数え上げる**（`IntMapLayers` の行＋レンダラの geojson source）。
                                  `read()` は**形状も属性も落とさない**。`provenance` は
                                  `{kind:'layer', layer, bounds, at, statedTime}`。
                                  #R735 で `toRaster()` を足した——`sampleAt` に答える**数値レイヤー**を
                                  格子に焼く（1 画素 1 await なので `signal` で中止でき進捗を報告する）。
                                  レイヤーが述べる時刻は**文として provenance に**、**時刻として読める
                                  ときだけ** `time` に入る。⚠ 呼び出し元は `js/gis-panel.js`
                                  （#R732 の時点では 0 件だった）
gis-ops.js                        **処理** `window.IntMapGisOps` — filter / buffer / clip / intersect /
                                  difference / union / dissolve / relate / aggregate の 9 つ＋#R735 の
                                  5 つ（sample / zonal / rasterMask / rasterDiff / timeWindow）＋#R738 の
                                  2 つ（join＝地域コードでの結合・compute＝式による計算列）。
                                  **出力もデータセットとして登録される**ので次の処理の入力になる。
                                  `kinds` が入力ごとの**中身**（vector / raster）を宣言し、既定は
                                  `vector`＝**既存の 9 つは格子を名前で拒む**。重い処理は
                                  `run(step,{signal,onProgress})` で**中止でき**、対の数え上げは
                                  `js/gis-index.js` に任せる。
                                  拒否は文ではなくコードで返す（文面は `js/gis-panel.js`）。
                                  ⚠ #R819: **「面積で重み付ける」には面積が 2 つある**ので `aggregate` の
                                  `weightBy` で選ぶ（`memberArea` ＝既定・地物自身の地面／`intersectionArea` ＝
                                  区域との交差の地面）。既定は動かさず、重みを持たない stat に付ければ
                                  **無視せず拒む**。⚠ **量は列も述べる**ので毎段打ち直さなくてよく、
                                  **誰が述べたか**が残る（`caller` / `column` / `band`）。
                                  ⚠ `rasterCalc` の式は**別スレッドで走る**（格子を組むのは今も `combine` で、
                                  置き換わるのは中の算術だけ。1 画素ごとに元の対を照合し、合わない画素は同じ式で
                                  ここで計算して、その件数を `stats.worker` が述べる）
gis-project.js                    **プロジェクトの保存** `window.IntMapGisProject` — IndexedDB。取り込みは
                                  本体ごと、処理は**段（レシピ）だけ**。`setParams(id, params, opts)` と
                                  `load(id, opts)` は `{signal, onProgress}` を取り、走者へそのまま渡す
                                  （#R738。中止しても終わった段は残り、残りは `stale` として名指される）。
                                  `setParams()` が引数を変えて
                                  下流まで再計算する——**commit-or-restore** で、失敗した段は元へ戻して
                                  `stale` を立て下流へ伝える。⚠ 基図・カメラ・有効レイヤーは持たない
                                  （`js/session-tabs.js` の持ち物）。
                                  #R819 で**結果の記憶**が入った（`cache`）。⚠ **ディスクに書かれるのは今も
                                  レシピだけ**で、これは**このタブの記憶の中に置く 1 回の実行の記憶**——鍵は
                                  **それを生んだ条件 5 軸**（入力の中身のバイト・`describe()` 丸ごと＋読者の宣言・
                                  op でない祖先の出自・パラメーター・カーネルの版）の sha256 で、**時刻は入らない**。
                                  版を述べない部分があれば**鍵を作らない**。⚠ **引いた記録は信じずに突き合わせる**
                                  ——記述が 1 つでも違えば捨てて op を走らせる。予算はバイトで溢れは LRU。
                                  使い回した段は `reused` として名指す（計算し直したとは報告しない）
gis-analysis-pipeline.js               **分析を、地域を変えて再実行できる手順として持つ** `window.IntMapGisPipeline`。
                                  段は Atlas の `gis` の action そのもの。`"$region"` と `"$step:<id>"` の 2 つの印が
                                  依存を**決める**（別に宣言しない）。`setRegion` は地域を使う段とその下流だけを再計算し、
                                  無関係な段は同じデータセットのまま `reused`。失敗した段の下流は `skipped` で `stale`。
                                  `capture(id)` は既にある系譜から作る（取り込み・Python は手順が無いので名指しで拒否）。
                                  定義はプロジェクトの保存（`save(name, {extras})`）に同梱され、開き直すと `restore`。
gis-forecast.js                   **外部の予測データを GIS へ戻す** `window.IntMapGisForecast`。実在する 2 つの公開 API
                                  （Open-Meteo の洪水＝GloFAS、気象予報）だけ。観測・モデル推計・利用者の条件・不確実性を
                                  **別々に**持つ（推計と不確実性は別データセット、観測は参照のみ）。取得に失敗した点は 0 でなく欠測。
                                  無料 API は非商用・データは CC BY 4.0（規約確認日を記録に持つ）。
gis-panel.js                      その操作卓（一覧・属性表・由来の連鎖・処理の実行・保存と読み込み）
map-feature-geometry.js           手動ツールと Atlas が共有する地物の経度範囲・線の両端・OSM 識別子。
map-tools.js                      対話ツール（投影ビュー・描画・Isolate・海路・見通し線・オブジェクト一覧・
                                  アウトライン・図形移動・到達圏（車・徒歩・自転車・公共交通）・3-D 弧）
map-readout.js                    座標・標高・レイヤー値・コンパスの読み出しと経緯線
dem-decode.js                     terrarium タイル 1 枚（256×256 RGBA）→ メートルの Float32Array（無データは NaN）。ページと
                                  src/dem-worker.js が同じ 1 本を実行する
map-tooltip.js                  地図のホバー用ツールチップ 1 面（`ensureMapTooltip` / `positionTooltip` /
                                `setMapTooltipHTML`）。アプリ中のホバー処理が全部これを `window` 経由で使う。
                                `js/app-body.js` から**まるごと**出したもので、幾何（クランプ・下側への
                                反転・`--tip-ax`）は #R175 の本文そのまま。⚠ 出した理由は `tests/r168 #8` の
                                shell 予算——**天井は上げず、同量以上を外へ出す**（#R195/#R196 の規則）
map-extras.js                     残りの自己完結した地図表面モジュール
locate-me.js                      **端末の現在地を 1 回読む唯一の実装** `requestFix()`。許可の事前確認（ブロック済みは
                                  待たずに言う）・25 秒の予算と外側の見張り・失敗の理由 5 種（unsupported / blocked /
                                  denied / unavailable / timeout）。文言は持たない（言うのは各入口）。Atlas の
                                  view.locate・「現在地から…」・map-extras.js の IntMapLocate（携帯 FAB とデスクトップの
                                  #btn-locate）が使う。読み取った位置は `IntMapLocate.start({fix})` に渡し、同じ要求で 2 回読まない
map-pick.js                       地図上の1点を拾う window.IntMapPick
map-typography.js                 このアプリの文字——どの書体が描き、どれだけの幅で出るか
object-opacity.js                 Objects の「不透明度」スライダーが何を意味するかの唯一の定義（線・点・ラベルは値そのまま、面の塗りは 0〜0.85）
place-labels.js                   地名・海洋名ラベルと、そのローカライズ。⚠ `name:ja` のうち**上流が壊している組**
                                  （地名の意味を漢字に訳したもの）を拒み、既存の鍵の並びに落とす。表は生成物で、
                                  正本は `scripts/build-osm-ja-rejects.mjs`
label-scale.js                    ラベルの大きさ window.IntMapLabelScale
class-highlight.js                ↳ 分類ラスタの「選んだ分類だけ」の 1 つの規則（選ばれなかった画素を灰×0.6・不透明度×0.28）。
                                  ケッペン（data-layers.js）と土地被覆（layer-packs.js の imwc:// プロトコル）が読む
feature-highlight.js              クリックした線（歴史国境・海底ケーブル）を地図上で光らせる 1 つの部品。カード／ポップアップが閉じると消え、同時に 2 本は残らない
compass.js                        方位の呼び名（9言語・16方位）window.IntMapCompass
chronos.js                        Chronos＝統一時間カーネル window.IntMapTime。下限は IntMapHistScale.FLOOR を読み、
                                  100 年未満の瞬間は `atUTC()`（`setUTCFullYear`）で作る
                                  ——`Date.UTC(1,…)` は 1901 年になるから（#R604）。時計は `makeClock()` が作る
                                  **地図ごと**の物で、IntMapTime はメイン地図の 1 個目（比較ウィンドウは 2 個目を持つ）
map-state.js                      地図の状態の**正本**（MapState）。視野・基図・時刻・共有レイヤー・比較窓・3D 地形・
                                  シミュレータ入力・リンクの題と一言（`captionText` が掃除して文字単位で切る）・Atlas のブリーフィング（`brief`）・読者の地図
                                  （`mymap`・持ち主は遅延 module で、値のあるリンクだけがそれを取りに行く `lazy`）・セッションの
                                  レイヤー集合を `SCHEMA` で 1 回だけ宣言し、URL ハッシュ
                                  （`encode` / `decode`）・共有リンク・セッション保存（`session()`）・Atlas の camera / time
                                  節はその写像。値は持ち主（`own`）の `read()` が返し、ストアは複製を持たない。復元は
                                  世代つきの 1 回の適用（`restore`）で、変化の通知は「復元」か「読者」かを述べる。
                                  外から来たフラグメントの書き直し（`canonical`）と、このページのアドレス＋クエリ＋フラグメントの
                                  組み立て（`pageLink`。共有リンク・埋め込み・マイマップ・自作ツアー・ブリーフィング・公開コレクション・
                                  ニュースのストーリーが使う）もここに 1 つ
link-codec.js                     リンクに文書を詰める**唯一の梱包（純関数）**——bytes ⇄ deflate-raw ⇄ base64url。展開は読み手が渡す上限で
                                  読むのをやめて 'too-large' と言う（切り詰めない）。自作ツアーの `t`（tours.js）とブリーフィングの `b`
                                  （atlas-briefing-codec.js）が使う。出力は以前の 2 つの写しとバイト単位で同じ。JSON をリンクに入れる
                                  文字（packText/unpackText: 'z' = deflate-raw + base64url、'j' = そのまま）と、ブラウザが保てるアドレス長の
                                  実測値 LINK_LIMIT_MEASURED もここ——ツアーの `t`・データスタジオの `ds`・ブリーフィングが読む
map-doc.js                        **地図ドキュメント（純関数）**——保存した地図・マイマップ・ツアー・Atlas の回答を 1 つの形
                                  `{v,id,kind,title,note,steps:[{state,title,say,ask}],origin,updatedAt}` にし、それぞれと相互に変換する
                                  （fromSavedView / toSavedView / fromMyMap / fromTourDraft / fromCustomTour / toTourInput / toTourLink /
                                  toLink / fromNotebookEntry / fromBriefing）。ノートの view を地図の状態の欄へ写す唯一の関数
                                  `stateOfNotebookView` もここ（ブリーフィングのリンクのカメラも同じ関数）。外から来たフラグメントは必ず codec が書き直す
                                  window 公開なし（import で読む）
briefing-link.js                  MapState の `brief` 欄（リンクの `&b=`）の持ち主。起動時から欄を持つのでアドレスの書き直しで
                                  ブリーフィングが落ちない。値を受けたら Atlas のカーネルを取りに行き、中身は見ない
historical-basemap.js             Chronos旅行中の自然地理ベクタ背景。現代政治境界を含むCARTO画像を置換し、Nowで復帰
hist-knowledge.js                 歴史地図が**どこまで分かっていて、どこからが分かっていないか**の測り方
                                  （ES module・DOM も地図も時計も言語も触らない純関数）。`measure()`＝0.25° 格子で
                                  「その年に地図が政体の中に置いている陸地のうち、第1級区分が覆う割合」（セル数と
                                  cos(緯度) 重みの面積の両方。重なる土地は一度だけ数える）。
hist-knowledge-hatch.js           表示対象ごとに当日の有効な行政区分の形を差し引き、斜線の面と被覆面積率を返す。
                                  世界集計は js/hist-knowledge.js の `measure()` を呼ぶ。
hist-sheet-pick.js                CShapes より前の年に**どの sheet を描くか**の規則（`nearestSheet`）の唯一の所有者。純関数。
                                  js/time-borders.js の `nearest` と scripts/hist-fidelity.mjs の `politiesAt` が同じ関数を呼ぶ
                                  ので、計器が測る sheet とページが描く sheet は食い違えない
                                  史料で確認した政体・期間・輪郭の裁定表も残余シート生成と代替表示で共用する。
hist-scale.js                     深い時間の**算術**だけを持つ純関数 window.IntMapHistScale。DOM も地図も時計も
                                  言語も触らないので検査が**評価**できる（#R570 の教訓）。①`decYear()`＝
                                  OpenHistoricalMap が書く10進年（実測 103,093 件に当てて決めた「その日の中点」）
                                  ②`ohmFilter()`/`inForce()`＝その瞬間にどの境界を描くか（式と述語の2つの読み手が
                                  同じ答えを返すことを tests/history-admin-tiers-checks.test.mjs #R604 ④ が測る）③`rail`＝Chronos の年スライダーの
                                  位置↔年（区分線形。折れ点は記録密度の実測）
ohm-rings.js                      OpenHistoricalMap の relation を多角形にする**唯一の持ち主**
                                  window.IntMapOhmRings。①`ringsOf()`＝member の way を、順序も向きも
                                  ばらばらのまま閉じたリングへ縫う ②`polysOf(rings, minArea)`＝入れ子を
                                  見て外環と穴に分ける。⚠ **面積下限の既定は 0**——クリックでは、その
                                  小片こそが押された単位かもしれない（下限を渡すのは束のビルドだけ）。
                                  DOM もネットワークも時計も触らない純関数なので、ブラウザのクリック
                                  経路（js/map-ui.js の `_eraGeom`）と scripts/build-hist-admin1.mjs が
                                  **同じ 1 本**を使い、tests/ohm-rings-checks.test.mjs (#R669) が**評価**できる
label-occlusion.js                名前を最前面に、地球の裏側のマーカーを隠す＋メモリ圧の見張り
                                  （⚠ その見張りは #R668 まで `isMobile()`＝幅で「携帯か」を訊いていたので、
                                  横向きの iPhone には**設置すらされていなかった**）
mem-budget.js                     **この端末が復号済み DEM タイルを何枚持ってよいか**（#R668）。同じ 262,144 B の
                                  タイルを 5 か所が別々の上限で溜めており、うち 4 か所は端末を一切見ていなかった
                                  （合計約 600 MB を携帯に許可）。1 枚の値段・端末・取り分を 1 か所で持ち、
                                  `deviceIsPhone()` が「携帯か」の唯一の答え。⚠ DOM も window も使わない——
                                  src/photo-geo-worker.js も import するため
border-style.js                   国境線を1本にまとめるスタイル層（どの線を国境とみなすかの条件 `NATIONAL_BORDER_FILTER` も）
frontier-fit.js                   地図上の国の形を 1 つにする。Natural Earth の国の多角形の陸の国境の辺（隣国と共有する辺）を、
                                  描かれている国境線（OpenFreeMap `boundary`）そのものに置き換える。Isolate のマスクと縁、
                                  場所のハイライト、Atlas の国ハイライトが全部この形を描く（`countryShapeOnMap`）
carto-basemap.js                  CARTO 基図の API キー・タイル URL 組み立て・地図上の帰属表示
esri-imagery.js                   Esri World Imagery の取得先（鍵があれば ArcGIS Location Platform、無ければ鍵なしの窓口）・タイル URL・拒否時の戻り・帰属表示の文
imagery-registry.js               衛星・航空画像の供給元を 1 件 1 オブジェクトで宣言する台帳（範囲・ズーム・時間軸・撮影日の分かり方・解像度・利用条件）。SAT_PROVIDERS・パネルの撮影日行・Chronos の時刻合わせ・Atlas `imageryInfo` が全部ここを読む
imagery-atlas.js                  Atlas の能力 `data.imageryInfo` の本体（遅延）— その場所・時刻に在る画像、撮影日（実測／選択／宣言の別）、解像度、利用条件、`apply` で切り替え
coast-line.js                     海岸線・湖岸線——国境線と同じ手法で makeCoastLine()
coastline.js                      **海までの距離**（#R495）— data/coastline.json.gz（Natural Earth 1:10m、2km 許容で
                                  簡略化）を読み、任意の点から**線分**までの大円距離を返す makeCoastline()。
                                  外洋のみの `coastKm` と、内海（カスピ海）を海に数える `seaKm` の 2 本立て。
                                  頂点は単位ベクトル（Float64）、内側ループに三角関数は無く acos は 1 クエリ 1 回。
                                  ⚠ js/coast-line.js（上）は描画用のレイヤーで、こちらは計測用。別物。
grid-style.js                     経緯線のスタイル層
layer-home.js                     カメラを動かしてよいレイヤーの表 window.IntMapLayerHome
layers/                           **レイヤーと基本表示の宣言** — 1 項目 1 ファイル `<id>.js`（175 本＝レイヤー 164 ＋基本表示 11、`kind: 'display'`）＋棚の一覧 `_shelves.js`
layer-manifest.js                 **どのレイヤーが在るか**（layer-manifest）— js/layers/ の宣言から導出する。`#layer-dropdown` の
                                  全チェックボックスの id・種類（レイヤー／基本表示）・棚・並び・「その他N件」・名前の i18n キー・既定 ON・共有リンク・
                                  遅延モジュール、と宣言そのもの（`layerDeclaration`）。⚠ 一覧と宣言の値は GENERATED LAYERS の印の
                                  あいだに写される生成物（`node scripts/layer-descriptors.mjs --write`・`npm run build` が先に書く。
                                  import しないのは起動経路のモジュール数のため）。DOM も window も持たない
                                  （Node の検査がそのまま import する）。棚の並べ替え（reorganizeLayerPanel）・既定 ON の一覧・
                                  タイル盤・共有リンク・お気に入りがここを読む。`packageOf(id)` / `loadPackage(name)` は宣言の
                                  `pkg` が名指すレイヤー・パッケージと、その literal な動的 import（呼ばれるまで何も取らない）
layer-rows.js                     manifest の DOM 側 — 基本表示 10 行を manifest から書く（index.html から移った）＋
                                  `whenBoxes`（行が挿入された瞬間に適用する。セッション復元の 220ms×25 回ポーリングの後継）＋
                                  `holdUntilDrawable`（スタイルが受け取れる前のレイヤーの `change` を預かり、受け取れる
                                  ようになってから箱ごとに1回配る。docs/MAP-LAYERS.md §7.2）＋`inFlight(watch)`（追跡した要求を
                                  `layer-state.js` にも渡す）＋`ownershipLearner(store)`（表の無い箱がどの描画レイヤーを持つかを、
                                  その箱の OFF の `change` を配送している最中に描かれていた層を隠した・外した書き込み
                                  ＝`GE().layers.onVisibility` だけから学ぶ。同じ数秒に現れた層は持ち物にならない。読み手は
                                  `data-layers.js` の `IntMapLayerAudit`。docs/architecture/08-ui.md）
layer-opacity.js                  各レイヤーの不透明度の読み書きをチェックボックス ID で登録し、Atlas と凡例で共有する
layer-state.js                    **レイヤーの状態の唯一の持ち主** `layerState`（window.IntMapLayerState）。箱ごとに
                                  loading / ok / failed（答えが「否」だった）/ unobserved（時間内に何も届かなかった）と理由を持ち、
                                  行に en+jp の印を出し、状態に入ったときに1回だけ `notify.js` で告げ、Atlas に `snapshot()` を渡す。
                                  自己修復の記録（`healed`）もここ。docs/MAP-LAYERS.md §7.2
layer-time.js                     **時刻 T でレイヤーが何を述べられるかの規則（純粋）** — `verdict(decl, at)` が stated（典拠が T を述べる）/
                                  carried（別の時点を述べ、それと言って描く）/ unstated（どの典拠も述べない）を返す。種類の語彙・
                                  `validate`（著者の無い日付を拒む）・en+jp の文。docs/architecture/07-map.md §7.4a
layer-time-decl.js                **175 行（レイヤー 164 ＋基本表示 11）それぞれの時間の宣言**（純データ・`TIME[id]`。1 層の記述の `time` 欄に入る形）。
                                  門は scripts/world-at-time.mjs --check（manifest と一致・全宣言が規則を通る・引用先が実在）
layer-time-kernel.js              **時刻 T の地図の機構** window.IntMapLayerTime — 述べられない箱を預かり（モジュールには地図自身の
                                  「オフ」、箱はチェックのまま）、述べられる時刻で配り直す。行（`nodata`）・凡例・Atlas
                                  （`coverage` / `active`）に理由を渡す。宣言は時計が現在を離れたときに読む。
                                  `verdict(id, clock, drawnBy)` は**どの地図の時計でも**・その地図で描く者を差し替えて答え、
                                  `judge(decl, clock)` は manifest に無い層（比較ウィンドウ独自の層）の宣言を同じ規則で判定する
time-lapse.js                     **タイムラプス**——メイン地図の時計を年／日／時の刻みで開始〜終了まで進める再生器。1 コマは
                                  描画が追いついてから（時間カーネルの判定・全タイル・その瞬間の国境）次へ進む。速度・ループ・
                                  prefers-reduced-motion（最遅に固定）。UI は Chronos パネル #ntl-lapse（news-timeline.js が初回に読む）、
                                  Atlas `time.lapse` と状態 `lapseState()`。録画のときはコマの受け手（sink）に描き終えたコマを渡す。
                                  書き出し欄 #ntl-rec を置き、開いたときに map-recorder.js を読む（`openRecorder`）。
                                  **予報の再生もこれ**——`startLapse({ instants, owner })` でモデルの有効時刻の列をそのまま再生し
                                  （wx-ecmwf.js の `play`＝凡例の再生ボタンと、Chronos の予報の再生が同じ 1 つの再生）、`lapseOwner()` が誰の再生かを答える
time-index.js                     **日付つき出来事の索引（1 つ）**——data/on-this-day.json の記録（国境の記録の変化日・戦争の記録の作戦・
                                  Wikidata が述べる出来事）の形・出典（`sourceOf`）・日付の精度と、その切り口：暦の日（`onDay`＝この日の歴史地図）・
                                  年（`inYear`＝年鑑）・時刻まで（`upTo`＝情報ダッシュボードの「出来事」）。戦争の記録の読み方（`warRecords`）は
                                  索引の生成器と年鑑が共有する。必要になったときに読む
year-book.js                      **年鑑（その年の世界）**——時計の瞬間を、地図が描く記録から読んだページにする（政体と描かれた面積・
                                  その年に国境の記録が変わる日（索引が日単位で持つ記録は time-index.js の年の切り口）・戦争の記録・
                                  Wikidata が述べる日付つきの出来事・Maddison・描けるレイヤー数）。Chronos パネルの「この年を読む」
                                  （news-timeline.js が押されたときに読む）と Atlas `time.yearbook`。docs/architecture/07-map.md §7.4b
map-recorder.js                   **タイムラプスの動画書き出しと、比較の 1 枚画像と、地図の絵葉書**——1 つの合成器（地図・その瞬間・
                                  出典・語標とリンク）。描き終えたコマだけを WebCodecs の VideoEncoder に時刻 k/fps で渡し、全コマが
                                  返ったのを確かめて容器に詰める（無いブラウザは MediaRecorder で、地図を待つ間は録画を止める）。
                                  出典は描いている層の典拠と #map-credit から（`drawnCredits`）、切らずに折り返す（`layoutFrame`）。
                                  絵葉書（`postcard`・共有パネルの画像タブ `createPostcardTab`）は題と一言のカードと、地図上の凡例を
                                  ページの DOM から読んだ絵（`rasterLegend`・`parseGradient`）を足す。形は `POSTCARD_SIZES`。
                                  比較窓がスワイプのときの絵葉書は**あの頃といまのカード**（`thenNowCard`：2 つの瞬間を左右に、
                                  見ている場所の名前は place-dossier.js `viewPlaceName`・`placeText`、2 つの地図の出典は `comparePanes`）。
                                  遅延チャンク（Chronos の書き出し欄・共有パネルの画像タブ・Atlas `time.lapse` record:true／`postcard` が読む）
map-cite.js                       **この地図を引用する**——共有パネルの「引用」タブ（`createCiteTab`・遅延チャンク）と Atlas `cite`（`citeNow`）。図の下の
                                  出典表記・参考文献 5 形式（`references`：APA 7・Chicago・SIST 02・BibTeX・RIS）・引用するデータ、歴史の国境が描かれていれば
                                  その GeoJSON（border-extract.js）。出典と日付は map-recorder.js の `mapCredits`・`clockLabel`・`clockReading` を読む
video-mux.js                      **符号化済みのコマを WebM／MP4 のファイルにする**（`muxWebM` / `muxMP4`）。符号化も DOM も時計も持たない。
                                  map-recorder.js がタイムラプスの書き出しで読む。順序の崩れたコマと鍵コマで始まらない列は拒む
notify.js                         **通知の唯一の実装** `notify`（window.IntMapNotify）。1 つの要素 #ai-toast・1 つの時計・
                                  role=status（polite）と role=alert（assertive）の 2 声を持つ 1 つの live region。同じ文の
                                  表示中の重複は読み上げ直さない。aiToast / satToast / imToast / _toast / toast / majorToast はここへ委譲
layer-dropdown.js                 レイヤーメニューとそのアコーディオン
layer-favs.js                     ★を付けたレイヤーとクイックピックのチップ
layer-previews.js                 レイヤーのサムネイル IntMapLayerPreviews
tile-warm.js                      カメラがこれから必要とするタイルを温める
wheel-zoom.js                     ホイールと、地図がどれだけ速く応えるか
view-controls.js                  傾きの上限と、視点高度の読み出し
map-projection.js                 投影——地球儀か平面か。平面地図は必ず巻き、それが再確認され続ける
basemap-switch.js                 携帯の「地図」画面 window.IntMapBasemapSwitch——ベースマップ（2 面の絵）・投影・
                                  基本表示（IntMapBaseDisplay.items() をスイッチで）・中心点の読み取り
opening-view.js                   アプリが開く視点——黒い地球ではなく、光の当たった地球
theme-sky.js                      テーマと空——アプリの色と、太陽の位置
sky-model.js                      空自身の色（Rayleigh ＋ Mie を march する）
limb-layer.js                     このアプリが描く大気の縁（評価時に IntMapGeoEngine.provideLayerKind で engine へ渡す）
night-side.js                     地球の夜側 window.IntMapNightSide
night-lights.js                   夜間光がいつの絵かを決める唯一の場所 window.IntMapNightLights
antimeridian-seam.js             世界ストリップの ±180° 端の黒い帯を測って埋める唯一の場所（夜間光の raster 層と夜側のモザイクが使う）
world-base.js                     全球衛星ベース window.IntMapWorldBase
world-floor-tile.js              全球衛星ベースの 1 タイルを切り出す関数（メインと衛星 worker が同じものを使う）
satellite.js                      衛星画像コントローラ
sat-proto.js                      衛星タイルの imapsat:// スキーム
solid3d.js                        地図の上に立つ閉じた立体
streamline.js                     地理的なベクトル場の流線 window.IntMapStreamline
coast-mask.js                     求めた解像度での海岸線 window.IntMapCoastMask
land-mask.js                      同梱の陸／海マスク window.IntMapLandMask
bathymetry.js                     同梱の海底地形 window.IntMapBathymetry
dem-source.js                     標高の出所と深さ（terrarium の native max = z15）
geodesy.js                        極と日付変更線に安全な幾何 window.IntMapGeodesy
```

### 3.5 `js/` — データレイヤー

```
data-layers.js                    データレイヤーの目録＋エンジン。宣言が `pkg` を持つ行はここに分岐を持たず、レイヤー・パッケージ
                                  （下の layer-pkg-*.js）へ 1 本の経路で委ねる（`_pkgSwitch` / `_pkgOpacity`・初めて切り替えたときに取る）。
                                  ⚠ 行数・window への代入数・名前で切り替える行は下がるだけ（scripts/layer-packages.mjs）
layer-pkg-subcables.js            **レイヤー・パッケージ** 海底ケーブル dl-subcables — 取得の梯子・描画の梯子・クリック情報・切替・不透明度
layer-pkg-histurban.js            **レイヤー・パッケージ** 歴史上の都市人口 dl-histurban — 人口に比例した円（記載ごとに1つ）・
                                  名前と数値（記載年つき）のラベル・人口の推移カード。切替時に初めて data/hist-urban.json を取得
layer-pkg-geopolitics.js          **レイヤー・パッケージ** 経済制裁 dl-sanctions・国連総会の採決 dl-unvotes・国境検問所 dl-crossings —
                                  主体→国の弧と国カード／加盟国の塗り分け（記録投票 1 件・検索・前後送り）／開閉で色分けした点と通過条件カード。
                                  規則は geopolitics-core.js。Atlas は whenPackage() で同じ描画に触る
layer-pkg-radar.js                **レイヤー・パッケージ** RainViewer レーダー dl-radar — フレーム索引・再生（window._rvPlayer）・4 分ごとの更新・切替
layer-pkg-thermal.js              **レイヤー・パッケージ** 火災・熱異常 dl-thermal — GIBS の日ごとの探査・24/48/72 h の重ね・再構築・不透明度
layer-pkg-launches.js             **レイヤー・パッケージ** ロケット打ち上げ dl-launches — Launch Library 2 を時計の前後の窓で 1 回読み、射場ごとに描く
layer-pkg-fireballs.js            **レイヤー・パッケージ** 火球 dl-fireballs — CNEOS（自前の中継経由）を時計の瞬間まで・エネルギーの対数で描く
layer-pkg-eclipse.js              **レイヤー・パッケージ** 日食の通過帯 dl-eclipse — 時計の次の日食（または指定した日食）の帯・中心線・限界
layer-pkg-alliances.js            **レイヤー・パッケージ** NATO dl-nato・EU dl-eu・国防費 dl-milSpend（部品を共有する 1 族）— 加盟年の色と凡例・
                                  Article 6 の切り取り・hover（window.IntMapNatoFC / IntMapEuFC）・国防費の 2 つの表し方・時計への追従・
                                  凡例が述べる加盟国数（描いている加盟国から）
layer-packs.js                    追加レイヤーパック（地球と空／土地被覆／ベータ2／宗教・言語／
                                  タイムゾーン／GIBS の科学プロダクト）
wb-indicators.js                  **世界銀行の指標の目録と、その取得の 1 本**——指標ごとのキー・系列コード（合算 `parts`・廃止系列の
                                  `fallback`）・名前・単位・国テーブルの欄（`stat`）と、`readWorldBank`（共有キャッシュ・同時 6 本・
                                  ok / none / unavailable と `late`）。系列コードと API の住所はここ以外の js/ に書かない
wb-layers.js                      世界銀行指標の塗り分けと最新統計の更新。行は指標のキーと色だけを持つ（系列・名前・単位は
                                  wb-indicators.js）。国別指標の行 `bx-wbind` の塗り手（`indicators()`・`paintIndicator`）と共有リンクの `wbind`
indicator-browser.js              **国別指標**——国の統計を 1 つのレイヤーで、検索と分野（その指標の行が立つ棚）で選ぶ（凡例の中）。
                                  同じ系列を塗る行は宣言の `measures` から 1 項目に。初めて行を点けたときに wb-layers.js が読む。
                                  Atlas `layers.indicator`。docs/MAP-LAYERS.md §7.2
world-packs-rows.js               世界データ層の行・共有ツールキット（_ui）・共有リンクの選択——起動時に要る部分だけ
world-packs.js                    世界データ層の本体——貿易・エネルギー・気象警報・潮汐・作物（初めて行を点けたときに取る）
precip-annual.js                  年降水量——国別平均ではなく実測グリッド
ocean-currents.js                 海流——同梱のアトラス盤
subcable-info.js                  海底ケーブル／陸揚げ地点のクリック情報ポップアップ。
                                  **地図には一切描かない**（線の paint/layout を読み書きしない）。
                                  `js/layer-pkg-subcables.js` から動的 import されるので eager には入らない
ocean-currents-field.js           海流——場のファイルの復号とストライド
osm-facilities.js                 実地調査された施設 IntMapFacilities
datacenters.js                    データセンターと AI インフラ IntMapDataCenters
railways.js                       世界の鉄道 IntMapRailways（OSM の実タグ・6軸の塗り分け・駅・詳細カード）
rail-schema.js                    鉄道の語彙 RailSchema。⚠ ビルド (scripts/rail/) とブラウザが同じこの1本を import する
cameras.js                        ライブカメラ層（export cameras）
beta-overlays.js                  ベータのオーバーレイ（export betaOverlays。火山レイヤー本体＝色モード4種・VEIによる大きさ・凡例・volcano.* コマンド）
volcano-intel.js                  火山の深さ window.IntMapVolcano（遅延）——噴火履歴11,043件・警戒レベルの4段・気象庁↔GVPの結合・詳細カード
volcano-layers.js                 火山の3レイヤー window.IntMapVolcanoLayers（遅延）——火山灰SIGMET・USGSハザード域・衛星SO₂
hist-courses.js                   粗い記録の国境線を、史料が述べる川・城壁の区間で引き直す**読み手**（data/hist-courses.js・
                                  scripts/build-hist-courses.mjs）。起動経路に載らない——js/border-coast.js が Cliopatria の線を初めて
                                  描くとき import する。差し替えは事実の期間（`days`）の間だけ効き、`epoch(t)` が線のメモの鍵
border-provenance.js              「この線の根拠」の核（常時読む・小さい）——束の行の指紋 `rowKey`、頂点の桁数 `decimalsOf`、
                                  押した点と周囲 8 点を覆う形 `shapesAt`、線を描く記録の登録 `registerReader`、全ての線を 1 本で受ける
                                  クリック `wireLineClick`（他の持ち主に譲る）。ビルドとテストも同じ `rowKey` を import する
border-provenance-card.js         「この線の根拠」のカード（押したときに読む）——両側の記録・識別子・日付を誰が述べたか・輪郭の精度・
                                  査読・ライセンス・調書、誤り報告への引き継ぎ。索引 `data/border-provenance-*.json` を読み、Atlas の
                                  `time.borderSource` もここが答える
border-extract.js                 **ある日の国境を持ち出す GeoJSON**（純関数・DOM なし）——描いている形ごとに記録・行・日付と誰が述べたか・識別子・
                                  ライセンス（`buildExtract`）。条件は形の行のファイルで api/v1/catalog.json の項目に結び、上流ごとに行へ当てる（`termsForSide`：
                                  `rowsFrom`・`contributes:'outline'`）。営利利用を許さない上流の形は輪郭を出さない／件数だけ。map-cite.js が呼ぶ
hist-bundles.js                   リングプールした歴史記録（data/cshapes.js・hist-borders.js・hist-eras.js・
                                  hist-admin1〜3.js と、border-coast.js の HIST_ADMIN_GAPS が列挙する継ぎ足しの記録）を読む**唯一の扉**
                                  window.IntMapHistBundles。束は Blob Worker で取得・JSON.parse・保持し、
                                  「その日に有効な行」「エポックの境目」「時代の1枚」を向こうで答え、ページには
                                  **その瞬間に描く行と環だけ**を同じ形の疎な写し（mirror）へ送る（環は1回だけ・
                                  SLICE_POINTS ごとに分けて）。穴埋め記録の継ぎ足しもここ。Worker が無いときは
                                  同じ関数（histJob）をページで走らせる。読み手は time-borders.js・time-admin1.js・
                                  war-layer.js・border-coast.js（docs/MAP-LAYERS.md・Architecture.md §7.4）。
                                  記録は丸ごとではなく、ビルドが年で切ったタイル（data/hvt/<名>.idx.json と
                                  <名>.jsonl.gz）から、その瞬間に要るチャンクだけを Range で読む（need → feed →
                                  問い）。タイルの名前は tilesOf が記録の名前から導く。1 地点を全時代について訊く
                                  `contains` も向こうで答える（箱ファイル `<名>.box.json` で候補を絞り、環の偶奇判定で決める。名前は boxesOf）
border-coast.js                   歴史的な輪郭のどの辺が「国境／区分境界」で、どの辺が「その記録が持つ海岸線の
                                  写し」かの**読み手** window.IntMapBorderCoast。印そのものは data/border-coast.js
                                  （規則と定数は scripts/build-border-coast.mjs）。#R564 で time-borders.js から
                                  切り出した——同じ読み方を time-admin1.js にも配るため（写さない）
                                  拡大時の詳細境界（OHM と、出版元の調査記録）も読み込み、形状の一致を確認して同じ境界経路へ渡す。
                                  調査記録の索引は index.json が指す別ファイルで、その記録の行が詳細を要したときだけ読む。
                                  ⚠ 第1級の区分へ OpenHistoricalMap の隣に継ぎ足す記録の**唯一の一覧** HIST_ADMIN_GAPS もここにある
                                  （令制国 data/hist-kuni.js・出版元の記録 data/hist-admin-surveys.js と -nc.js・穴埋め
                                  data/hist-admin-fill.js・IntMap の復元 data/hist-admin-recon.js）。各記録はファイル・global・海岸線印の鍵・`derived`（true＝IntMap の導出／
                                  false＝出版元が日付を述べた記録）・`nonCommercial` を持つ。読み手は time-admin1.js（描く）・
                                  scripts/hist-fidelity.mjs（測る）・build-hist-admin-fill.mjs と build-hist-admin-surveys.mjs（譲る・書く）・
                                  build-border-detail.mjs（調査記録の詳細を作る）。別のモジュールにしないのは起動経路の
                                  モジュールを 1 つ増やさないため（鍵 `set` はこのファイルが読むもの）
                                  ⚠ 印は環の索引でも**環そのものの同一性**でも引ける——時代帯は
                                  collection を丸ごと渡してくるので、束の名前を知らずに印へ辿り着く
radiation-obs-core.js             実測放射線の**データ**——feed の 2 つの主張（stations／reference）・日付モードの
                                  再読込・薄い観測網の chunk 追従・near()・時系列を、`fetch` と feed の base を
                                  **引数**として受け取り、window を知らずに持つ。世代番号で dispose 後・新しい
                                  load 後の返答を捨てる。Node のテスト・worker・Atlas が同じ観測を持てる
radiation-layer.js                実測放射線 window.IntMapRadiationObs（遅延）——上の core の**ブラウザ入口**。
                                  3 つの描画レイヤー・凡例・観測局ポップアップと時系列・時計連動を、runtime の
                                  capability `layer.radiation` の active scope が所有する（OFF で一括返却）。
                                  Layers 行・Atlas・simulator は同じ 1 実装に届く。⚠ js/sims.js の拡散simulationとは
                                  別物（あちらは模型、これは観測）。正本 docs/RADIATION.md
time-borders.js                   時間軸の上の歴史的国境 IntMapTimeBorders
time-admin1.js                    時間軸の上の歴史的**地方区分**（第1級行政区分）IntMapTimeAdmin1。上の双子——
                                  同じ時計・同じ 45ms・同じ日単位エポック索引・同じ「旅行中か」の判定で、
                                  旅行中は現代の `ref-admin1` / `ref-admin2` と `ofm-admin1` を隠し、その日付の
                                  `imta-line` / `imta-lbl`（第1級）と、z6 以上では `imta2-line` / `imta2-lbl`
                                  （第2級・別束・ズームで初めて取得）を描く。線は多角形ではなく
                                  `imta-ln-src` / `imta2-ln-src`＝**国境の run だけ**（js/border-coast.js）。
                                  relation id を持たない単位（js/border-coast.js の HIST_ADMIN_GAPS の記録）はタイルが運びようがないので、
                                  `imta-gap-line`（source `imta-gap-src`）が**タイルの生死に関係なく**描く——
                                  塗りは `imta-line` / `imta-vt-line` と同一（docs/MAP-LAYERS.md §7.7）。
                                  切替盤 `window._applyAdmin1` もここが持つ
                                  （app-shell に行数の余白が無い）。被覆は部分的なので `coverage()` /
                                  `note()`（9言語）が「線が無い国は記録がまだ無い」と言い、IntMap の導出と
                                  出版元の記録を別に数える。
                                  **記録の無い土地は地図の上に斜線で描く**（`imta-know-fill` / `imta-know-lbl`・
                                  source `imta-know-src` / `imta-know-lbl-src`・js/hist-knowledge-hatch.js を旅行時に
                                  動的 import）。`coverage().known` がその日付の割合と、同じ土地の二重主張の
                                  種類別の件数（data/hist-claims.json）を返し、Atlas の `time.coverage` が読む
                                  （docs/MAP-LAYERS.md §7.7・記録は data/hist-admin1.js）
hist-admin-changes.js             史料に基づく行政区変更を形状・線・地点履歴に反映し、同じ境界を描く訂正対象の上流線を区間単位で調整する。
hist-admin-frontiers.js           政体の両側・日付・外周の照合で、同じ歴史境界を国境と区分線が共通の座標で描く。
hist-admin-frontier-paths.js      共有境界の外周を同定する Geoscience Australia の現行州境。対象日への移動時だけ読む。
hist-country-courses.js           条約等が日付を示す国境変更を両国の輪郭と共有する区間の線に適用する。
admin-display-hierarchy.js        出典・管轄域・有効日に基づき、行政区分の境界線と歴史地名の表示階層を決める
admin-present.js                  過去の日付の**国境**が今と同じ所を決める純関数（`makeRegion`・`PRESENT_EPS_KM`）と、線を切る道具
                                  （`clipLines`・`ownPieces`・`rowIsToday`）。time-borders.js（国境）がそこを現在の線で描く（docs/MAP-LAYERS.md §7.7）
admin-continuity.js               過去の日付の**地方区分**で今の線を描く土地を決める純関数——変更を追跡している資料がその土地を対象にし
                                  （`trackedGround`・台帳 data/hist-admin-continuity.json）、変わったという記録が無い所（`evidenceOf`・
                                  `makeContinuity`・`nearLines`・`CONTINUITY_TOL_KM`）。time-admin1.js と scripts/hist-continuity.mjs
                                  （npm run check:histcontinuity）が同じ関数を評価する（docs/MAP-LAYERS.md §7.7）
border-same-place.js              過去の日付の国境が**今の国境と同じ位置**にある区間を、記録の位置誤差の内で今の線と照合する純関数
                                  （`samePlace`・`statedOtherwise`・`SAME_PLACE_RECORDS`）。time-borders.js が画面のタイルの線で（連続性の台帳と
                                  一緒に起動後に読み込む）、scripts/hist-border-continuity.mjs（`check:bordersame`）が全世界で同じ関数を呼ぶ（docs/MAP-LAYERS.md §7.13）
time-countries.js                 時計の年から見た Countries タブ
history.js                        歴史的国家／同一性／マディソン系列
hist-cities.js                    時計の年の**都市名** IntMapHistCities（6474都市・`ofm-city` の text-field を match で包み、各分岐を `distance` のガード半径で括る・記録は data/hist-cities.json）
hist-places.js                    Pleiades の独立した歴史地名 IntMapHistPlaces。遅延取得した出典レコードを
                                  `imhp-lbl` に描き、IntMapPlaceReaders へ出典IDによるカードを登録。
                                  現代都市の改名は行わず、概略の名称期間と代表点の限界を保持する
hist-urban.js                     歴史上の都市人口の**規則の正本**（純関数）。時刻 T に都市が示す数値（その年以前で最も新しい
                                  記載年の数値を、その年の窓の中でだけ）・人口の推移・名前での検索・収録基準・1 回だけの遅延取得。
                                  地図（layer-pkg-histurban.js）と Atlas（time.cityPopulation）とテストが同じ関数に訊く
geopolitics-core.js               経済制裁・国連総会の採決・国境検問所の**規則の正本**（純関数）。リストの結び付け・弧、時刻以前の
                                  最後の採決・記号の二表記・検索・復号、最寄りの検問所・開閉・通過条件。地図・経路パネル・Atlas とテストが同じ関数に訊く
opening-hours.js                  OpenStreetMap の opening_hours を、その地点の IANA 時間帯で、ある瞬間に評価する（純関数）。読める書式の範囲を
                                  持ち、それ以外は「評価できない（unread）」をトークン付きで返す——開いている・閉まっているとは言わない
us-elections.js                   すべての米大統領選挙 IntMapUSElections（州をクリックするとその州の票と選挙人）
net-health.js                     インターネットの健康状態の**2行**（障害／到達性）IntMapNetHealth（**eager**——行と IntMapOS 命令だけ・`ROWS` が行の正本）
net-health-live.js                その測定そのもの（**on-demand**・`__imNetHealth`・`PROVIDERS` が観測網の正本／信号の一覧は応答から発見／docs/INTERNET-HEALTH.md）
elections.js                      各国の**国政選挙** IntMapElections（選挙区で塗り、凡例は議会全体・国と選挙を選ぶ／**国名も政党名も1つも持たない**——すべて data/elections/ から来る。正本 docs/ELECTIONS.md）
                                  `atPoint`: 点を含む選挙区を各議院の最新の選挙から（index.json の `cover` で読むファイルを絞る）・`open`: 選んだ選挙で行からオンにしてそこへ着く
election-cover.js                 境界の版ごとに「その多角形が触れる 1° の格子」——ビルドが書き、`atPoint` が読む 1 つの符号器（1 版 1 箱では日付変更線や海外領土で地球を覆った）
war-fronts.js                     戦争の**6行**（WW1／WW2／朝鮮／ベトナム／中東／ユーゴ）IntMapWarFronts（**eager**——行と IntMapOS 命令だけ・`ROWS` が行の正本）
war-layer.js                      戦争の層そのもの（**on-demand**・`__imWarFronts`・戦争ごとに1インスタンス／凡例に日スライダーと再生）
                                  `atPoint`: 1 地点（または国——今の国土に問い、当時その土地を持った国を割合つきで・前身の国の記録と印して）がどの戦争でどの陣営に・いつからいつまで置かれたかと、日付つきの出来事——塗りと同じ規則
war-geom.js                       戦線の線で国の輪郭を切る幾何 `WarGeom`（ビルドとブラウザが同じ1本を使う）
industry-web.js                   産業の相関 window.IntMapIndustry
outbreaks.js                      感染症アウトブレイク window.IntMapOutbreaks（**eager**——行と Atlas 命令が
                                  起動時に要る）。WHO Disease Outbreak News 3,195件（1996〜）を
                                  国ごとの点に。同梱の `data/who-don.json.gz` ＋ WHO から直接読む最新分。
                                  ⚠ **病名の正規化規則（`window.IntMapWhoDonName`）はこのファイルの最上位**
                                  にあり、`scripts/build-who-don.mjs` が `node:vm` で読む（#R660）。
                                  病原体・国・発生日・公表日は WHO の構造化フィールド、
                                  症例数・死亡数だけが散文なので `supabase/functions/who-don` が読む
                                  （docs/MAP-LAYERS.md §7.15）
companies.js                      企業データセットと時価総額のライブ算出 IntMapCompanies
company-data.js                   企業アトラスの読み口（索引1枚＋1社ぶんのプロフィールを遅延取得・施設語彙の正本） IntMapCompanyData
relation-evidence.js            世界グラフの関係の状態——確認済み／推定／未確認と、それぞれを支える根拠（出典・規則）。記録のない関係を補完させない純関数
reference-data.js                 参照データ表
tables.js                         参照データ表（大きい方）
gazetteer.js                      ニュース地点解析の内蔵ガゼッティア
```

### 3.6 `js/` — ニュース

```
news-claims.js                    媒体間で食い違っている数量を取り出す規則（純粋なモジュール）。
                                  UI も scripts/news-events-eval.mjs --diffs も**この 1 本**を呼ぶので、
                                  ブラウザの外から歩留まりと精度を測れる
news-brief.js                     出来事の「読める中身」を組み立てる規則（純粋なモジュール）。原文の
                                  文の切り出し・1 系列 1 文・同一配信の除外・主要な数字・一致・
                                  「最新で何が更新されたか」。UI も
                                  scripts/news-events-eval.mjs --brief も**この 1 本**を呼ぶ
news-events.js                    出来事単位の News（一覧・カテゴリ chips・詳細・媒体間の相違・★）。
                                  遅延取得（IntMapLazy の newsEvents）で、束ね方は決めずにサーバーの
                                  結果を読む。正本は docs/NEWS-EVENTS.md
                                  一覧の上に取り込みの健全性の 1 行（`news_ingest_health()`）を出し、
                                  国の日報と企業パネルが読む行を開く口（`openRow`・`columns`）を持つ
event-past.js                     **この土地の過去**——ニュースの出来事の地点を、IntMap の歴史の記録に照らす節（出来事の詳細の
                                  ボタンで取りに行く・Atlas `news.eventPast`）。治めた政体は place-history.js、記録上の戦争は war-layer.js
                                  `atPoint`、国政選挙は elections.js `atPoint` が答え、ここは束ねて描くだけ。位置が国の代表点の出来事は地点の
                                  年表を出さずに国の戦争と選挙だけ（粒度は news-cluster.js の `representativeKinds`）
                                  （docs/NEWS-EVENTS.md §18）
news-pulse.js                     「国ごとのニュースの脈」のレイヤー行と IntMapOS 命令と窓口
                                  `IntMapNewsIntel`（**eager**——行・名前・命令だけ。本体は news-intel.js）。
                                  ストーリーの扉（`IntMapNewsIntel.story`・命令 `newsstory.open`・`?story=`）と
                                  今日の世界の扉（`IntMapNewsIntel.edition`・命令 `newsedition.open`・`?edition=`）もここ
news-edition.js                   今日の世界（その日のニュースを 1 つの版として）のカード——前回からの件数・
                                  上位 10 件（媒体の数の順）・地図の番号のピンと再生・カテゴリと国・過去の日のチップ・
                                  リンクとテキストのコピー。遅延取得（IntMapLazy の newsEdition）。正本は docs/NEWS-EVENTS.md §18
news-edition-core.js              その計算の全部（純粋なモジュール）——窓（直近 24 時間／UTC の 1 日）・どの出来事が
                                  窓に入るか・順位・前回以降・国とカテゴリの集計・`?edition=`・前回の時刻（このブラウザ）。
                                  node が本番のデータで同じ関数を評価する
news-story.js                     ストーリー（見出しが同じ語を含む出来事を日をまたいで束ねたもの）のカード——
                                  語のチップ・再生できる年表・地図（初報の時刻の色・広がりの線）・広がりの数。
                                  遅延取得（IntMapLazy の newsStory）。正本は docs/NEWS-EVENTS.md §17
news-story-core.js                その計算の全部（純粋なモジュール）——どの語を提案するか（名前の判定・PMI）・
                                  日ごとの年表・地点と国・広がり（最寄りの先行地点への線）・再生位置・`?story=`。
                                  node が本番のデータで同じ関数を評価する
news-intel.js                     ニュースの脈（国ごとの出来事の件数と増減・Chronos に従う）・国の日報
                                  （件数・30 日・カテゴリ・報道の多い出来事・同じ国の IODA の障害と前後のニュース）・
                                  企業が出てくる出来事と地図上の線。遅延取得（IntMapLazy の newsIntel）。
                                  正本は docs/NEWS-EVENTS.md §16
news-intel-core.js                その計算の全部（純粋なモジュール）——地点 → 国（10 m の輪郭と海岸の許容）・
                                  窓と直前の窓・増減・塗りの値・障害とニュースの結び付け・取り込みの判定・
                                  大円の線と距離（`arc`・`km`。ストーリーの広がりも同じ 2 つを使う）。
                                  node が本番のデータで同じ関数を評価する
freshness.js                      「いつ時点か・誰が測ったか」の 1 つの部品（新しい／N 時間更新なし／
                                  確認できなかった／未確認を別の文で言う）。ニュース・ネット障害・企業・
                                  選挙のどれもが使える
news-feed.js                      ニュースの取得・キャッシュ・見出しの翻訳
news-ui.js                        ニュース一覧・ピン・リーダー
news-context.js                   記事 → 場所／媒体の解決
place-terms.js                    news-context.js の地名照合器——語ごとの正規表現を最初に届いた照合で作り、
                                  取りこぼしの無い前置フィルタ（先頭／末尾 3 単位）で届きうる項目だけを調べる
news-cluster.js                   Atlas `research.events` の**ブラウザ側アダプタ**。判定は共有の
                                  `supabase/functions/_shared/news-cluster.js`（#R334）が行う。ここは記事の形の
                                  適合と、主題の点の選び方だけ（#R340）
news-sources.js                   どの媒体からニュースを取るか window.IntMapNewsSources
news-timeline.js                  ニュースのタイムマシン用タイムライン帯
newsgeo.js                        NewsGeo — 決定論的（非AI）のニュース地点解析
article-reader.js                 サイドバー内の記事リーダー。本文取得は 2 段（r.jina.ai → プロキシ経由の
                                  記事 HTML）で、両段あわせて 1 つの上限。上流のエラーページは本文にしない
```

### 3.7 `js/` — Atlas と AI

```
atlas-persona.js                  Atlas の人格の**正本**（名前・製品名の表記・立場・由来・性格・対人姿勢・事実優先・
                                  意見・感情表現・自己設定・非開示。全 system prompt の先頭に入る唯一の写し）
atlas-console.js                  Atlas カーネル（自然言語コンソール／OS コマンド面。435 KB）。dispatch は
                                  switch ではなく能力の項目の run を 1 回引く参照で、run に渡す依存 K を組む
atlas-paint-wait.js               Atlas — 描画の待ちを **1 か所**に（描ける状態になった瞬間に進む）。ハイライト・多角形・線・ピン・勢力図の各描画は 600〜700 ms 刻みの手書きポーリングを持っていた（12 か所）。エンジンの `whenCanDraw()` に訊き、国データ待ちだけ `ensureData()`。柵は 6 秒の 1 つ（フレームの出ないタブ向け）
atlas-controls.js                 Atlas — 実 UI コントロールとモジュールメソッドへの全操作面
atlas-reading.js                  Atlas — 主題の上に着く到着（見出し＋説明＋起点チップ＋入力欄へのフォーカス）。
                                  `arrive()` は地図の右クリック `askHere` と読む面の `askReading()` の
                                  **両方**が呼ぶ 1 つの組み立て。起点は固定文ではなくその 1 件が持つものから導く
atlas-examples.js                 Atlas — 例文チップの候補プール（視界のプール `V` ＋ 国のプール `P` ／
                                  世界のプール `W` ＋ 点クリック用の `HERE`。選ぶのは `choose()`）
atlas-view-subject.js             Atlas — 「いま何を見ているか」の測定（視界に入る国・陸と海の割合・
                                  名前のある水域・タイルが名指す地名と山・戦略拠点・km 単位の縮尺）
atlas-styles.js                   Atlas パネルのスタイルシート 1 本（atlasPanelCSS）
mcp-oauth-callback.js            mcp-oauth-callback.html の動き（素のまま配る）——戻り先のクエリを開いた IntMap のページへ渡して閉じるだけ（mcp-oauth）
atlas-mcp-oauth.js                Atlas — MCP サーバの OAuth（メタデータ発見・Client ID Metadata Document／動的登録・PKCE・更新・失効。mcp-oauth）
public-suffix.js                  Public Suffix List による登録可能ドメイン判定（OAuth の「同じサイトか」。a.co.jp と b.co.jp は別）
public-suffix-data.js             上の規則データ（scripts/build-public-suffix.mjs が生成・MPL-2.0・2026-11-19 版）
atlas-mcp-client.js               Atlas — 汎用 MCP クライアント（Streamable HTTP の発見・実行・CSP/CORS の失敗理由・外部出力を信頼できないデータとして囲う。mcp-client）
atlas-metrics.js                  Atlas — 国の指標の集合 1 つ（METRICS＋XMET）と、その名前を解く解決器 1 つ。
                                  各レコードが自ら名乗るラベル（5 言語＋現在の言語）で引き当て、拒否は有効な全鍵を列挙する
atlas-geo-resolve.js              Atlas — 場所・地域の解決とカメラの寄せ方。
                                  ⚠ **「場所が渡されていない」と「渡された場所が解決できなかった」は
                                  1つの事実の2つの値**で、`whereMiss()` がその区別の唯一の持ち主（#R667）。
                                  dispatch の拒否 8 か所がこれを通る。**渡されていなければ呼び出し側の文を
                                  そのまま返す**ので、今読める拒否は 1 つも変わらない
atlas-goal-verify.js              Atlas — 依頼を答え手とは別に読む検証（atlas_verify の 1 回の呼び出し）。ループへ渡す verify を作る。
atlas-held-data.js               Atlas — ターン前から地図が持っていて、ターンが一度も入力にしなかったデータを数える観測器。検証役（atlas-goal-verify）へ事実だけを渡す。
atlas-map-delivery.js             回答が採用した操作の地物 ID、表示証拠から得た未達、返信先の照合。
atlas-reply-recovery.js           同じタブの Atlas 回答、場所カード、採用した GIS の版と地図操作を復元する。
atlas-reply-widget-actions.js     回答の操作部品を押したとき、保存した GIS の版を解決して操作やワークスペースへ渡す。
atlas-reply.js                    Atlas — 返答の描画（安全な markdown・コード／数式・GFM 表・出典カード）
atlas-annotate.js                 Atlas — 返答本文の小注釈（単位換算・UTC→現地時刻・略語34語の展開）と、
                                  ホバー／タップで出る一枚。印は mdMini が返す HTML 文字列に入る
atlas-markdown.js                 Atlas — 返答の**ブロック構造の解析器**（#R494）。行 → ブロック木 →
                                  semantic DOM（`<p>`／`<h1>`〜`<h6>`／`<ul>`／`<ol>`／`<li>`／
                                  `<blockquote>`／`<hr>`）。入れ子リスト・番号付きリスト・項目内の
                                  複数段落・複数行引用・エスケープされた markdown を扱う。
                                  ⚠ 余白は**吐かない**——CSS（`js/atlas-styles.js`）が決める
atlas-progress.js                 Atlas — 回答中の作業一覧。実行器のライフサイクルと planner の step を購読し、
                                  返答の泡の兄弟として 1 操作 1 行を積む（済んだ行は消えない）。行の言葉は
                                  能力の category から、引数は能力の引数 schema から導く（綴りの一覧を持たない）。
                                  `.atl-stage` の生成・再武装・撤去もここが正本。
atlas-live.js                     Atlas — ストリームで届く 1 手を、届いている間に見せる。返答の JSON を
                                  届いた順に読み（`turn` が先に来るので、文が答えか途中の一言かを文より先に知る）、
                                  答えは泡の下書きへ・途中の一言は作業一覧へ・推論の要約と「次: …」は考え中の行へ。
                                  地図の上の HUD（操作の開始と終了）と、体感の待ち時間の計測
                                  （`IntMapAtlasDebug.latency()`）もここ。⚠ 何も決めない——下書きは答えではない
atlas-float.js                    Atlas — 設定「Atlas の回答の表示: 地図の上に浮かべる」。同じ `#atlas-panel` を
                                  地図の左の半透明カードへ付け替える（会話と入力欄。2 つ目の実装は持たない）。
                                  タブを開くとタブへ戻り、離れるとカードへ。待機中は薄く、ホバー／フォーカスで戻る。
                                  スマートフォン幅・ワークスペース・埋め込みでは浮かべない。設定が選ばれたときだけ読み込む
atlas-plan.js                     Atlas — 計画の台帳と地図の上の計画。`plan` 道具（Atlas が目標・手順・いまの手順を
                                  宣言する）、手順ごとの状態を実行器の判定から導く台帳（`makeAtlasPlan`。DOM なし・
                                  `runTurn` の `opts.plan`）、モデルへ戻す `promptBlock()`、HUD の中の計画カードと
                                  手順が描いたものへの移動（`makePlanView`）。⚠ 手順を決めない・観測できなかったものを完了にしない
atlas-image-continue.js            Atlas — 画像添付ターンが画像読解で終わらず通常のエージェント経路（GIS・Web・委譲）へ続く仕組み。続けるかは画像読解モデル自身の
                                  `continueWithTools`（質問文への文字列規則ではない）。読解結果を文脈として渡す（`agentContext`）。DOM なし。
atlas-geoplan.js                  Atlas — 地理空間分析の仕様（`plan` 道具の `geo`）。対象地域・時点・必要データ（出所と完全性と解像度）・演算・実行環境・
                                  成果物を構造として持ち、書かれていない項目（gaps）を列挙し、`check:true` のとき IntMap の
                                  レイヤーと世界のカタログ（STAC/OGC）に存在を問う（`preflight`）。DOM なし。
                                  ⚠ 何も既定値で埋めない・何も拒否しない・カタログは全域被覆を証明できない（`unproven`）
atlas-highlight.js                Atlas — コードブロックのシンタックスハイライト（#R494）。外部依存なしの
                                  8 文法（js/ts・python・json・html/xml・css・sql・bash・yaml）＋
                                  未知言語のフォールバック。出力は必ず esc 済み。配色は
                                  `HIGHLIGHT_CSS`（light / dark の 2 組）
atlas-sims.js                     Atlas — 飛行・弾道・爆風・標高・勢力のアニメーション表示
atlas-result-facts.js             Atlas — 道具の結果に、その道具のパネルが示す事実（衛星の直下点と次回通過・天気の数値・旅程）を文として載せる
atlas-result-reuse.js             Atlas — 同じコードを同じデータに当てた分析を、前回の結果で答える（鍵は内容の指紋・出力が生きている間だけ）
atlas-research-search.js           Atlas — research.search: 複数の検索語を原文の言語・国・出典サイトを指定して同時に検索し、このターンで取得済みのものは再取得せず「実行済み」と答える。不足・矛盾・変えた方法を記録して返す
atlas-era-highlight.js            Atlas — 過去年を表示中の国ハイライトを、その年の政体の面（所有者 gloss 込み）で描く／その面の外接矩形（カメラの枠取り）／**Atlas が塗ったものの申告**（`_imAtlasPaint`）
atlas-sources.js                  Atlas — 外部の証拠源（首脳・ライブニュース・POI カタログ）
atlas-verify.js                   Atlas — 回答のコード側検証（内容分類・算術・出典・地図化の可否）
atlas-claim-check.js            Atlas — 検証のうちプログラムで決められるもの（座標・形・単位）を判定し、主張に一意の ID を付ける（子 AI には解釈と因果だけを尋ねる）
atlas-attach.js                   Atlas — 添付ファイルの正体をバイト列に訊く判定器 `ATL_FILE` と全画面ビューア
atlas-attach-log.js               Atlas — 会話 1 本ぶんの添付の台帳。新しいテキストの先頭と受領した範囲を管理し、過去の添付は版を指定して
                                  attach.recall で再読できる。編集の巻き戻しに追随
atlas-file-view.js                Atlas — 添付ファイルの**中身**を全画面ビューアの中に描く（PDF はブラウザの表示器へ、
                                  表は中身の列の揃い方で判定して表として、長い本文と大きな表は残りの量を述べる
                                  ボタンで畳む）。全画面の枠そのものは `atlas-attach.js` が 1 本だけ持つ
atlas-effort.js                    Atlas — 考える強さ（自動・高速・標準・深く考える・最大）の選択と保存とメニュー、自動のときの強さの判定（atlas_effort の 1 回の呼び出し）
atlas-msg-tools.js                Atlas — メッセージごとの操作バー（コピー／再試行／編集）とその場編集
atlas-notebook.js                 Atlas — **調査ノート**（atlas-os）のページ側。終わったターンを綴じる・パネルの帯とシート・
                                  再現（runDirect＋restorer で読み返し）・今と比べる・もう一度訊く・書き出し／読み込み・アカウント同期
atlas-notebook-store.js           Atlas — 調査ノートのデータ（記録の形・行ごとの差分・検索・Markdown／ファイル・IndexedDB・同期の突き合わせ）。DOM なし
atlas-knowledge-store.js          Atlas — **統合知識層**のデータと規則（主張＝確認済み／推論／矛盾／古い情報・出典の再確認可否・場所/期間/世界ref・supersedes/contradicts・想起の絞り込み）。DOM なし
atlas-knowledge.js                Atlas — 統合知識層のページ側（既定オフの利用者スイッチ・端末の IndexedDB ストア）
atlas-knowledge.js                Atlas — 統合知識層のページ側（端末の IndexedDB ストアと、アカウントのコピーを動かす入口）
atlas-knowledge-prefs.js          Atlas — 統合知識層の 2 つのスイッチ（端末・アカウント）と、設定画面の行「Atlas の知識」。起動時に読む小さな部品（ストアは使うときに読み込む）
atlas-knowledge-sync.js           Atlas — 統合知識層のアカウントのコピー（atlas_knowledge_claims）。新しい方を採る・別の端末で消えたものは「不在」で消す（墓石なし）・読み込みが失敗したら端末には触れない。DOM なし
atlas-knowledge-identity.js       Atlas — 世界オブジェクトが何の鍵で呼ばれるか（ref と外部 ID）をセッション索引と永続グラフに訊く。主張に鍵を持たせ、別の綴りの質問から同じ対象の主張へ届かせる。DOM なし
atlas-briefing.js                 Atlas — **ブリーフィング**（調査をリンクで手渡す）のページ側。作成画面（ノートの回答を選ぶ・並べる・
                                  メモを含めるか・リンクの長さ・コピー／共有／プレビュー／ノートのファイル）と、リンクから開いた人の
                                  読む画面（回答・根拠と時刻・記録時の行を地図に描く・地図を再現・今と比べる・ノートに保存）。
                                  Atlas が `thisTurn` で頼んだ回答は、ターンが綴じられた時点でブリーフィングになる
atlas-briefing-codec.js           Atlas — ブリーフィングのデータ（ノートの記録→ブリーフィング、deflate-raw＋base64url の詰め込みと
                                  展開の上限、検証はノートの normalize、リンクは map-state の encode が書く）。DOM なし
atlas-selfcheck.js                Atlas — 自己診断（system.diagnose）が Atlas 自身について読む 3 つ: 起動した能力の登録と能力モジュールの
                                  突き合わせ・ai-proxy の疎通（公開鍵だけの POST に 401 auth＝在る、throw＝観測不能）・宣言されたボタンの有無
atlas-gloss.js                    Atlas — 回答文の語句を選択→右クリック（タッチは長押し→「解説」）で開く
                                  用語カード。意味・**この文での意味**・背景を AI が生成する。文脈は描画済みの
                                  DOM（その吹き出しと直前の質問）から採るのでカーネルの状態に依存しない。
                                  専用クォータ（`askAIGloss` → `x-intmap-lane: gloss`）で動き、
                                  質問回数を消費しない。同じ語×同じ回答はキャッシュして再要求しない
atlas-loader.js                   Atlas に手を伸ばすと Atlas を取りに行く window.IntMapAtlas
ai-core.js                        Atlas の AI 通信・利用枠・設定
atlas-country-ids.js              境界データが宣言している国の識別子を読む唯一の場所（#R742）。ISO の alpha-3／alpha-2／numeric-3 を
                                  同じ識別子の別表記として読み、FIPS 等の別体系は列で除く（Germany の FIPS は "GM"、ISO alpha-2 の
                                  "GM" は Gambia）。2 つの feature が主張する token は誰も同定しない。名前だけの要求は読まずに
                                  具体地名の解決器へ落とす。検査は tests/atlas-country-ids-checks.test.mjs (#R742)。
atlas-capabilities.js             **能力レジストリの正本**（#R318）— IntMap が何をできるかの唯一の一覧。
                                  297 能力 × 別名・分類・副作用・生成物・危険度・確認要否・必要な対象・
                                  遅延モジュール、および観測器と検証器。起動バンドル側（Atlas 抜きで参照可）。
                                  行・planner の方針・カメラの事後条件は能力の項目（atlas-cap-*.js）の写しで、
                                  `GENERATED ROWS` / `GENERATED POLICY` / `GENERATED CAMERA GOALS` の印の間を
                                  `node scripts/atlas-caps.mjs --write` が書く（手で編集しない）
atlas-caps.js                     **能力ひとつ＝項目ひとつ**の仕組み — 項目（行・説明文 doc・方針 policy・事後条件 goal・
                                  チップ chips・schema・run）の検証と、そこから dispatch の表・schema の表・登録表の行・
                                  方針の表・カタログのブロック（catalogueBlocks）を導く関数、旧 switch の default
                                  （unknownAction）、schema の組み立て関数、能力の `run` への扉 makeCapRunDoor（build はカーネルに各能力ファイルの
                                  `run` 抜きの写しを渡し、`run` はチャンク `atlas-cap-runs` を初めて要るときに取る。`scripts/atlas-caps-split.mjs`）
atlas-caps-modules.js             ⚠ 生成物（`node scripts/atlas-caps.mjs --write`）— 能力の名前空間ファイルの一覧（js/ から発見・遅延チャンクだけが読む）
atlas-cap-account.js              Atlas の能力 — 自分のアカウントのデータの目録と書き出し（account.*。account-data-center）
atlas-cap-attach.js               Atlas の能力 — 添付の取り寄せ（attach.recall）
atlas-cap-board.js                Atlas の能力 — 操作できる画面（ボード）の合成と復元（board.compose / board.restore）
atlas-cap-chart.js                Atlas の能力 — グラフの合成（chart.compose）
atlas-cap-file.js                 Atlas の能力 — ファイルを作る（file.create。PDF・Word・PowerPoint・Excel・HTML・Markdown・テキスト・CSV・JSON）
atlas-file-make.js                  ファイル作成の DOM 側（lazy atlasFile）— 描画・グラフ/地図の画像化・書き出し後の読み戻し・保存カード
file-doc.js                         ファイルの文書モデルと Markdown の読み取り（全形式の書き出しの元）
file-pdf.js                         PDF の組版（日本語の行分割・ページ分割・表）と、ベクター（Type3 字形）での書き出し・読み戻し検証
file-glyph.js                       PDF の字形 — 端末のフォントで描いた文字の輪郭を marching squares で取り、1000 単位の閉パスにする
file-office.js                      docx・pptx と xlsx の「文書→シート」の対応、ZIP の読み戻し検査（xlsx の書き手は office-writer.js）
zip-store.js                        **唯一の ZIP**（stored 方式の書き出しと CRC 付き読み戻し）。docx・pptx・xlsx・検証が共有
file-text.js                        md・txt・html・csv・json の書き出し
atlas-cap-compute.js              Atlas の能力 — Python の隔離実行（compute.run・綴り `python`。実行は `js/compute-sandbox.js`）
atlas-cap-jobs.js                 Atlas の能力 — 永続ジョブの入口（`jobs.start` / `jobs.status` / `jobs.cancel` / `jobs.amend`）。ターンを閉じてもサーバ側で続く仕事を始め・見て・止め・指示を足す
atlas-cap-data.js                 Atlas の能力 — データの問い合わせ・分析・読み取り（data.*）
atlas-data-classify.js            意味分類と処理状態を持つ派生データセットを登録する。
atlas-data-decide.js              候補IDの選別と、登録済みテキスト列からの原文抽出を扱う。
atlas-cap-dialog.js               Atlas の能力 — 回答と問い返し（dialog.*）
atlas-cap-geo.js                  Atlas の能力 — 似た地域を探す（geo.similar）／複数年の変化・地域の分類・変化の解釈・予測モデル（geo.ml。js/geo-ml-run.js の扉と引数の束縛）・行政区分の人口（geo.regionStat。js/admin-stats.js）
atlas-cap-model.js                Atlas の能力 — 専門モデルを探す・実行する（model.find / model.run。js/specialist-models.js の扉）・2 時点の画像の変化（geo.imageChange。本体は js/imagery-change-atlas.js）
atlas-cap-layers.js               Atlas の能力 — レイヤーの切り替え・透明度・レイヤー別の操作（layers.*）
atlas-cap-learn.js                Atlas の能力 — 学ぶクエスト（learn.quest：出題の開始・挑戦リンク・状態・終了）
atlas-cap-map.js                  Atlas の能力 — 地図への描画・強調・計測・消去（map.*）
atlas-cap-mcp.js                  Atlas の能力 — 外部 MCP サーバ（mcp.servers / connect / call / act。mcp-client）
atlas-cap-navigation.js           Atlas の能力 — ナビゲーション（navigation.*）
atlas-cap-news.js                 Atlas の能力 — ニュースの分類（news.category）
atlas-cap-notebook.js             Atlas の能力 — 調査ノート（notebook.list / open / compare。前に調べたことを探す・地図を戻す・今と比べる）
atlas-cap-knowledge.js            Atlas の能力 — 統合知識（knowledge.remember / recall / forget / setting）
atlas-cap-briefing.js             Atlas の能力 — ブリーフィング（briefing.share：ノートの回答や「この回答」をリンクにする／
                                  briefing.open：リンクから開いたブリーフィングの回答を読み、その表示に戻す）
atlas-cap-panel.js                Atlas の能力 — パネルを開く・閉じる（panel.*）
atlas-cap-photo.js                Atlas の能力 — 写真の撮影地点探索（photo.locate）
atlas-cap-places.js               Atlas の能力 — マイプレイス（アカウントに保存した場所）の保存・一覧・表示・削除と、見守る場所の
                                  開始・停止・ダイジェスト・既読（places.*。my-places / watch-places）と、
                                  地図の保存・保存した地図を開く・コレクションの公開と公開の停止（places.saveView / openView / publish / unpublish。collection-workspace）
atlas-cap-reader.js               Atlas の能力 — 回答文の語句の解説（reader.gloss）
atlas-cap-research.js             Atlas の能力 — 調べて答える（research.*。brief・地図報告・歴史地図・出来事）
atlas-cap-routing.js              Atlas の能力 — 経路・到達圏・ドローン（routing.*）
atlas-cap-settings.js             Atlas の能力 — 設定（settings.*）
atlas-cap-sim.js                  Atlas の能力 — シミュレーター（sim.*）
atlas-cap-system.js               Atlas の能力 — 汎用の逃げ道とモジュール操作（system.*）
atlas-cap-time.js                 Atlas の能力 — 時刻（time.*）
atlas-reasoning.js                Atlas の 3 つの答えを**構造**にする純関数（シナリオ research.scenario の 4 欄・期間の変化 time.changes の差分と順位・相関 panel.correlate の報告）。DOM も window も持たず、tests/atlas-reasoning-checks.test.mjs が評価する。相関パネルも同じ報告を描く
atlas-cap-ui.js                   Atlas の能力 — 返答の中の UI（ui.*）：インラインの操作（ui.inlineControls）と宣言的なビュー（ui.compose・綴り `dashboard`）。
                                  操作の行の描画は 1 か所（controlRows）で、両方が使う
atlas-cap-view.js                 Atlas の能力 — カメラと表示（view.*）
gis-map-source.js                 原図ファイル・添付をブラウザで読み、プレビュー・抽出と GIS 登録をつなぐ
gis-map-source-store.js           原図の版、ページ別の途中経過、復元済み地物をブラウザ内に保存する
gis-map-registration.js           原図のアフィン・二次座標変換、検証点の空間配置、分類、既存 GIS を使った面の比較
gis-map-raster-linework.js        原図画像の色を選択した線の細線化、未観測の途切れと補間の記録
gis-map-overlay.js                位置合わせした原図を対応点の凸包内で画素の色と透明度を持つ GIS 格子にする
gis-map-linework.js               PDF のストローク演算列と SVG 要素から原図座標の線を抽出
atlas-cap-web.js                  Atlas の能力 — ウェブ検索（web.search：複数の問いを同時に）・取得済み証拠の読み直し（web.evidence）・ウェブサイトの操作とファイル取得（web.browse・web.fetchFile）。データポータル等を検索・リンク辿り・フォーム送信し、返ったファイルを GIS データセットにする
data-tables.js                    **生成物** — `data/` のファイルが自分で宣言した表（`rowTables`）の索引。`node scripts/data-tables.mjs --write` が書き、
                                  `check:datagov` が照合する。js/atlas-query.js がこれを読み、宣言された表をすべて `data.query` の表にする
atlas-query.js                    **データ横断クエリエンジン** window.IntMapQuery（#R495）— FROM 表 /
                                  WHERE 列条件 / NEAR 空間結合 / ORDER / LIMIT。表（cities・countries・
                                  earthquakes・volcanoes・facilities）と列（pop・precipMm・coastKm・elevM・
                                  tempC・国別統計・任意の World Bank 指標）はレジストリなので、データセットを
                                  1 行登録すれば同じ条件・結合・出典表示がその日から効く。条件は**費用の安い順**に
                                  評価し、ネットワーク列は生き残った行にだけ払う。打ち切りは必ず結果に印字する。
                                  遅延モジュール（`atlasQuery`）。dispatch の入口は js/atlas-cap-data.js の data.query の run。
atlas-catalog-text.js             Atlas — planner に渡す能力の説明文。**チャンクの順と見出し**（CATALOGUE_CHUNKS・60）だけを
                                  持ち、本文は各能力の項目の `doc` 断片から組み立てる（旧 SYS() の本文とバイト単位で同じ）。
                                  ブロックが「どの能力を説明しているか」を断片から知るので関連分だけ送れる
atlas-anomaly-score.js            **分野横断の異常度**（#R397）— 地震・台風・洪水・火山・警報・紛争などを
                                  1つの尺度に載せる。深刻度は**種別ごとの固有スケール**（Mw／カテゴリ／VAL／
                                  CAP の4段）、他に影響人口・地理的範囲・平常時からの乖離・新しさ・確度・
                                  国際的重要性の7成分。`why` に成分の内訳を残すので順位を説明できる。
                                  ⚠ **偏りは標本の偏り**だった——USGS は数百行、他は数行。各種別の上位
                                  だけを競わせる（出力の割当ではない：真に地震の日は地震が1位になる）
atlas-geo-object.js               **地点の1つの形**（#R397）— GeoObject＝ID・名前・緯度経度・種別・日時・出典・
                                  確度と **provenance**（user_specified / map_click / feed_coordinate /
                                  event_location / geocoded_point / resolved_place_centroid / model_named）。
                                  `mergeKnown()` がコードの座標を回答の地点名へ戻すので、再ジオコードしない。
                                  ⚠ 代表点は `pointLike` ではない＝「その地点」として扱わない。
                                  `worldObject()` は同じ型に **type・ref・bounds・time・articleIds・evidenceIds・sources・links・facts** を足す
atlas-world-objects.js           **実世界オブジェクトの索引と関係**— 地震・出来事・記事・施設・都市・火山・企業・地点を
atlas-work-store.js             Atlas — 作業成果物のデータ（成果物の種類・版・版どうしの比較・作業場の選択・Markdown／ファイル・端末の保存は調査ノートの store を再利用）。DOM なし
                                  `worldObject`（`atlas-geo-object.js` の型）へ書き下ろすアダプタ、セッション内の索引
                                  （`register` / `find`）、`relation` / `related`（linked ／ near かつ（concurrent または
                                  時刻なし）。**時刻だけでは関連にしない**）、描画 1 本（`relatedGroups` / `relatedHtml`）。
                                  能力（`research.object` / `research.related`）と地点カードが**同じ単一インスタンス**を読む
atlas-geo-ledger.js               **この会話が解決した場所の台帳**（#R489）— 1度解決した地点を
                                  種別・国コード・正規名・**stableId**・座標・**その回答の中での役割**として
                                  ターンを越えて保持する。`resolve()` は再ジオコードの前に引かれ、
                                  `contextLines()` が次のターンのプロンプトへ**識別子として**渡る。
                                  時間窓（`setWindow`）も質問ごとに1度だけ固定して持つ。
                                  ⚠ 地点の**形**は `atlas-geo-object.js` のもの（provenance ごと受け取る）。
                                  ⚠ 従来ターンを越えたのは `actLabel` の**26文字**だけで、次のターンは
                                  同じ地名を自分の文章から**文字列として**取り直していた
atlas-answer-view.js              **回答が描かれたときの視点**（#R543）— `window.IntMapAnswerView`。
                                  重ね描きのスナップショットとチップは #R118 からあり「その回答の図形をもう一度描く」は
                                  動いていた。**どのスナップショットも持っていなかったのが「視点」**——カメラの位置と、
                                  この製品では何より**時計**。1950 年の回答の図形が 2026 年の基図の上に描き直されるのは、
                                  その回答の地図ではなく別の主張である。⚠ **カメラ・時計・基図・投影は正確に戻し、
                                  レイヤーは点けるだけで消さない**——後から読者が点けたレイヤーを黙って消すのは、
                                  画面に何も出ないまま読者の作業を壊すこと。代わりに `extraLayers` として報告し、
                                  呼び出し元が「同一の視点だ」と言い張らずに済むようにする。⚠ できなかったことは
                                  `skipped` に理由つきで残す（レンダラ不在・時計不在・消えたレイヤー）。
                                  撮るのは `IntMapAtlasState.snapshot` そのもの（#R397 から camera / time /
                                  activeLayers を読んでいる観測器）で、私有の読み手を作らない＝状態ブロックと食い違わない。
                                  遅延ロード（`atlasAnswerView`）——押されたときだけ運ぶ
atlas-chart.js                    **数字を図にする層**（#R543）— `chart.compose`（中核ツール `chart`）。
                                  line / bar / scatter / timeline を **HTML 文字列**として返す（返答本文は
                                  `_atlCompose` が毎回組み直すので、DOM を後から挿す装飾は次の操作で消える）。
                                  ⚠ **出所 (`source`) の無いグラフは拒む**——最も信じられやすい形だから、根拠を必ず載せる。
                                  ⚠ **線は実点3・棒は2・年表は日付つき2件**を下回ると描かずに拒む（widget-render.js の
                                  「与えられていない傾向は描かない」と同じ規律・同じ理由）。数でない値は落とし、
                                  **何件落としたかを caption に書く**。目盛りは 1/2/2.5/5×10^k の nice-number（js/ で唯一）。
                                  色は `--chart-cat-1..10`（atlas-styles.js）で、この層は色を1つも知らない。
                                  描いた点・棒・出来事に `data-mark` を刻み、**観測器はその成果物を数える**（主張ではなく）。
                                  遅延ロード（`atlasChart`）——起動グラフの modules 284 を動かさないため
atlas-geo-refs.js                  **回答文・凡例・地図が共有する「地理オブジェクトへの参照」**— `map.compose` が置いた地点と形、
                                  その回答の間に台帳（atlas-geo-ledger）が解決した場所を**同じ形（ref）**で持つ。
                                  地図に置いたかどうかに関わらず回答文でクリックでき、広がりのある対象（川・国境・行政区域）は
                                  全体が収まるカメラを返す。名前の一覧は持たない（解決された事実から導く）。純粋関数
atlas-entity-cards.js             **回答の下の場所カード**（atlas-entity-cards）— `map.compose` の図形を 1 場所 1 枚にまとめ（識別子で結合）、読者の言語の出典ラベルで名付け、図形ごと・カードごとの切り替えを描く。純関数（DOM・エンジンなし）。
atlas-map-compose.js              **地図説明を1回で合成する層**（#R511）— `map.compose`（中核ツール `compose_map`）。
                                  地点（役割つき・番号順）・地点間の関係（大円の弧・流れは矢印・影響は破線）・
                                  塗り分け（highlight 経路へ委譲）・全体を収めるカメラ・同じ番号の凡例を
                                  **1回の呼び出し**で描く。地名は台帳（atlas-geo-ledger）→ ジオコーダの順に
                                  **コードが**解決し、解決したものは役割ごと台帳へ戻す。解決できなかった地名は
                                  **名前で `unplaced`** として Atlas と読者に報告する（座標を発明しない）。
                                  `linkProse()` が回答文中の地名に番号バッジを付け、hover で地図の印と双方向に光る。
                                  `shape:"area"|"line"` の項目は実形状を描き（出典つき・導出は破線）、取れなければ
                                  `shapesUnresolved` で報告して点や線で代用しない（atlas-shape-resolve）。
atlas-shape-resolve.js            **名前の実形状か、正直な「無い」か**（atlas-real-shapes）— 面は highlight の梯子、線は
                                  川筋と Nominatim の線を注入で使い、`real`／`derived`（作った形・手段つき）／拒否を返す。
                                  矩形・種類違い・同名多数は形として返さない。純関数（網は全部注入）。
                                  ⚠ 描画元は `atl-compose-src` 1本——`atlas-capabilities.js` の paintNow が
                                  この source を数えて「描いたか」を観測する。
                                  ⚠ **1つの依頼＝1つの地図**（#R551）— 同じターンの2回目は2枚目ではなく
                                  **同じ地図の次の版**（`meta.artifact`）。版は地図全体を言い直す。
                                  未配置の理由は not_found / timeout / not_attempted / over_item_limit に
                                  分かれ、**回復可能なものは全部** Web 検証の1回の問い合わせへ載る
atlas-admin1.js                   **第1レベル行政境界を、同梱ファイルから**（#R489）—
                                  `data/admin1-world.json.gz`（4,515 ユニット／247か国・#R290 で同梱）を
                                  **セッション1回**読み、名前・現地名・ISO 3166-2・HASC で引く。
                                  `hlTarget()` が `resolveHlTarget` の**ネットワークより前の段**。
                                  ⚠ 同名2ユニットの決め手は**問い合わせ側の行政区分語**（州/oblast/область…）
                                  ——あれば面積の大きい方＝「Moscow Oblast」は市ではなく州
atlas-agent.js                    **ターンの進行**（#R406）— Atlas が1手ごとに「最終回答」か「tool 呼び出し」を
                                  選び、機械的な結果を受けて次を選ぶ。ツール名の実在・引数の型・必須引数・
                                  回数の上限だけを見て、意味は一切決めない。DOM も network も触らない。
                                  返答は `{"turn","tool_calls","answer_mode","final_text"}` で、**決める順に**
                                  並ぶ（strict schema はプロパティ順に生成される・#R663）。`answer_mode`
                                  （text / map / chart / mixed）と `turn`（final / continuing）はどちらも
                                  **Atlas が宣言**し、ループは宣言と機械の記録が食い違う final だけを
                                  `map_not_drawn`／`chart_not_drawn`／`output_not_produced`／`no_calls_issued`
                                  として差し戻す（schema 検査と同じ種類の整合。1 つの門・回数でなく進展で止まる）
atlas-skills.js                   **Skill**（手順書）の発見・段階読み・門 — `searchSkills`（find_capability の答えに名前と1行だけ添える）／`readSkill`（1節ずつ）／`audit`（本文が名指す能力・引数が実在するか。`npm run check:capabilities`）
atlas-skills-data.js              Skill の宣言データ（en+jp の散文だけ。使う能力は本文から導出する）。初期: 歴史的国境の比較・衛星画像の変化検出・産業立地の一次分析・港湾物流リスクの比較
atlas-toolsurface.js              **道具の面**（#R406）— 中核9ツール＋`find_capability`（レジストリの全 297 を検索・到達可能 294）／
                                  `run_capability`（ID指定で起動）。tool 呼び出しを旧 dispatch の action へ翻訳する
atlas-view-ground.js              **見たものの裏づけ**（#R589）— `look_at_map` に「フレームの中に何があるか」を持たせる層。
                                  ①レンダラが実際に描いたラベル（中心に近い順）②フレームに重なる OSM の名前付き地物
                                  （`cover`／`inView` という2つの尺度で順位づけ）。**タグの許可表は持たない**——
                                  タグをそのまま渡し、判断は Atlas に返す。**見つからなかったことは文として書く**
                                  （空欄は「知らされていない」と「そこには無い」を区別できない）。座標の桁数もここが決める
atlas-video-frames.js            動画を Atlas が読める1枚にする。クリップを等間隔（各区間の中央・0秒と末尾は避ける）の最大9フレームに
                                  サンプルし、時刻を焼き込んだコンタクトシート**1枚**にする。画像は1リクエスト4枚までで写真と比較する
                                  枠を残すため。全プロバイダが読める形（Gemini だけが生の動画を受ける）。音声は送らず、その旨を
                                  `caption()` が述べる。`extract` は document を引数で受け、デコード不能な動画は黒いシートでなく null。
atlas-switch.js                   **回答内の切り替え（tabs / steps）を押した側**（atlas-ui-parts）— `ui.inlineControls`/`ui.compose` の controls が描く、選択肢ごとに能力呼び出しを束ねたスイッチを押したとき、その呼び出しをモデル往復なしで Atlas の dispatch に流す。
                                  押下時にも `switchCallProblem` で再検査する（マークアップは信頼しない）。入口は `makeAtlasSwitch(deps)` の1つだけ。
atlas-view-capture.js             **Atlas の目**（#R493）— 画面のキャプチャ1本と、1ターン分のフレーム台帳。
                                  **入口は `makeViewCapture(deps)` の1つだけ**（tests/layer-boot-graph-checks.test.mjs #R175 ③ が
                                  「動的 import でしか届かない export は死んだ export」と見るため）。
                                  `captureCanvas` は Screenshot ボタンが #R200 から撮ってきたのと**同じ**絵
                                  （WebGL を render tick 内で読む／#R231 の1座標系／DOM オーバーレイ合成）で、
                                  共有パネルの「画像」（map-recorder.js の postcard）と Atlas の両方がこれを呼ぶ。`captureFrame` は撮った**画素を台帳に置き**、
                                  transcript には小さな機械記録だけを返す（画素は vision channel で次の呼び出しへ）。
                                  ⚠ render tick から来なかったフレームは**受け取らない**——描画されていない
                                  WebGL バッファは全面 (0,0,0) で、黒い矩形は失敗ではなく自信のある誤答になる
atlas-hist-urban.js               Atlas の `time.cityPopulation` の本体——歴史上の都市人口の記録に、ある年の大都市・ある都市の人口の推移を訊き、
                                  値（`exec.cityPopulation`）と同じ事実の文で返す。規則は hist-urban.js。初回の呼び出しで動的 import（Atlas のチャンクに載せない）
geopolitics-atlas.js              Atlas の data.sanctions・data.unVote・data.borderCrossings の本体。記録を geopolitics-core.js で読み、show のときは
                                  行を利用者と同じ change で入れ、描いた数を地図から読み戻して返す。初回の呼び出しで動的 import
atlas-schemas.js                  **引数の schema**（#R406）— 297 能力ぶんの型・列挙・範囲と `required`/`anyOf`。
                                  各 schema は能力の項目（js/atlas-cap-*.js）が宣言し、ここはそれを組んで引く。
                                  綴りは同じ項目の run が実際に読む名前から取る（発明しない）
atlas-policy.js                   **中核指示**（#R406）— 1段落の中核指示（情報源の優先順位＝
                                  IntMap 内部データは最後／地図を触ってよい条件／座標の provenance の読み方）と、
                                  目的未達の判定文。⚠ 人格ではない（人格の正本は atlas-persona.js のみ）
atlas-working-memory.js           **長い作業の作業記憶**— 目標・決定済み条件・完成した作業・保存した数値・出典・未解決を
                                  別々の構造で持つ。ツール結果は原本のまま ref（`t<ターン>.<call>`）で保管し、
                                  `read_result` が前のターンの ref・`path`（1 値）・`memory`（全記録）に答える。
                                  ブロックは毎ターン 1 回だけ入力へ再注入（履歴が落ちても残る）。tab 内の引き継ぎ
                                  （sessionStorage）と handoffText。モデルの判断は縛らない
atlas-turn-continuity.js          **早く終わったターンが残すもの**（#R419）— ①訊いた質問を会話の記録へ
                                  1行として残す（`actLabel` は `a.question` を読んでいなかったので
                                  `ask ""` と記録され、次のターンからは「一度も訊いていない」に見えた＝
                                  3回訊き直した）。②中止の印は**考え中の点だけ**を置き換える
                                  （旧: bubble ごと `innerHTML` 差し替え＝利用者がいま答えた質問が消えた）
atlas-turn-results.js             **1つの操作は、返信の中で1ブロック**（#R441）— そのターンの結果のうち
                                  どれを返信に載せるかを決める。①回答の族は #R159 のまま（主題ごとに最良、
                                  同点なら先に書いたもの）。②**同じ操作の繰り返しは最後のもの**——同一性は
                                  action の型と引数、または結果が自分で名乗った `meta.resultKey`。
                                  ⚠ 唯一の防壁が「描画済み HTML の文字列比較」だったので、経路は素通りした
                                  （`data-rset` が経路セットごとに変わる）。Atlas の呼び出し回数は制限しない。
                                  ③**版を持つ成果物は順位づけない**（#R551）— `meta.artifact` を名乗る2件は
                                  `revision` の大きいほうが残る。アプリが保持しているのが最新版なのだから、
                                  点数で古い版を選べば「もう無い印」を説明する返信になる
atlas-ui-render.js                Atlas が宣言したビューの部品を、初回と復元時に同じ手順で描く。
atlas-ui-spec.js                  **Atlas が宣言するビュー**（declarative-workspace）— `ui.compose` の仕様（JSON）のブロックの種類・欄・上限の表
                                  （BLOCKS／LIMITS）と、そこから導く schema（viewSchema）・カタログの形（blockShapes）・検査（checkView）。
                                  ⚠ 検査は**全部の問題を経路つきで**返し、未知の種類・未知の欄・上限超え・URL・HTML を理由つきで拒む（黙って落とさない）。
                                  描くのは IntMap の部品だけ——図の値の札・表（返答の Markdown 表へ）・地名のボタン。`chart`／`controls` の
                                  ブロックは chart.compose／ui.inlineControls の dispatch に渡す（描画器を 2 つ作らない）。DOM なし
atlas-executor.js                 IntMapOS.execute() の中身（#R318）— 解決・可用性・引数検証・入力要求・
                                  前後の観測・完了待ち・事後条件・構造化結果・ライフサイクル・競合の直列化
atlas-results.js                  全操作が返す1つの形（#R318）。`ok` は `status==='completed'` からの導出で書けない
atlas-legacy-result.js            能力の `run` が返す `R(ok, html, extra)` と、その中の文 `note` / `warn`（`proseMark` の印）。K で手渡さず import する（呼び出しを 1 つの関数へ辿れるように）
atlas-table.js                    **調べた値の行 → データセット**（`data.table`）。位置の列を読み、単位は呼び出し側が述べたものだけを運び、位置の無い行は行のまま数える（純関数）。
atlas-run-ledger.js              Atlas — 1 つの仕事（1 ターン）の費用・時間・使ったモデルとツールを 1 件に集計する（観測するだけで、制限はしない）
atlas-turn-metrics.js           Atlas — 回答 1 件ごとの所要時間・費用・繰り返し・根拠付き主張の割合を数と時間だけで記録する（判定も制限もしない）
atlas-state.js                    アプリの状態をデータとして持つ（#R318）。各サブシステムが provider を登録し、
                                  モデル向けの文章はそこから派生する。ターン台帳（目標・計画・結果・objectId）
atlas-claim-evidence.js           Atlas — 委譲と統合知識が使う主張照合。取得本文の文・表セルを対象、指標、期間、数値、単位、比較条件に結び付ける。
atlas-evidence.js                 Atlas — 証拠レジストリ（#R350）。ソースが入ってよい唯一の入口。URL の正規化と
                                  拒否理由、追跡パラメータの無視、重複の統合、捏造ホスト名の検出。1 回の呼び出しに
                                  束縛されるので、同時に走る 2 つの回答が引用を取り違えられない
atlas-web-evidence.js             Atlas — セッションの Web 証拠ストア。開いたページ・描画したページ・実行した検索・検索が引用した出典を 1 つの
                                  ストアに持ち、親ターンと委譲の子が共有する。URL は atlas-evidence.js の正規化で同一視、同時の同じ取得は 1 回に
                                  まとめ、鮮度（TTL）の内は取得済みを返し（拒否ではなく由来と年齢を添える）、参照 ID で読み直せる。出典は落とさない
atlas-answer-contract.js          Atlas — 回答の契約（#R350）。AnswerEnvelope の schema（ai-proxy と同一）・
                                  主張の意味区分（構成比／成長寄与／供給能力…）・単位クラス・文中の数値の読み取り
atlas-answer-audit.js             Atlas — 回答の監査（#R350／#R472）。冒頭結論と本文の矛盾、統計系列の混同、%とポイント、
                                  裏付けのない数値、本文中の URL など 39 のコードを構造から出す。所見であって判決ではない
atlas-answer-pipeline.js          Atlas — 台帳 → 1 回の呼び出し → 監査 → Atlas へ報告（#R350／#R472）。
                                  監査は回答を書き換えず・削らず・問い直さない。所見は Atlas が読んで判断する
atlas-answer-render.js            Atlas — 構造化回答の描画（#R350）。引用記号と出典カードはレジストリからのみ生成し、
                                  モデルが書いた URL はリンクにしない
atlas-number-evidence.js          Atlas — 数値・単位と証拠 ID を結び付け、回答の引用が語順だけに左右されないようにする。
atlas-answer-sources.js           Atlas — 道具を使った回答の出典。実行した道具の結果（meta.provenance）・描かれた国境の記録・
                                  地図の出典表記から一覧を作り、返った値と等しい本文の数字に [n] を付け、線の出自カードと引用を開く
```

### 3.8 `js/` — 分析・パネル・シミュレーション

```
analysis-panels.js                分析パネルの EAGER SHELL ——「起動時に走るもの」だけ:
                                  3つのファクトリ登録・#btn-correlate と #edu-mount/#btn-edu の生成・
                                  言語切替の再翻訳・地図クリックの転送、そして
                                  IntMapCorrelate / IntMapEdu の非同期ファサード（呼ばれてから実装を取りに行く）。
                                  国の時系列は stats-compare.js の時系列表示（`timeline`）。調査は Atlas の能力 research.brief（チャットで訊く。専用ボタンは無い）
analysis-correlate.js             ↳ 相関・散布図の実装          __imAnalysisCorrelate（遅延）
analysis-world-events.js          ↳ 世界の出来事の実装 __imAnalysisEvents（遅延）——time-index.js の索引を**地図の時刻まで**新しい順に並べる（手書きの表は無い）
analysis-edu.js                   ↳ 学習モード・地図クイズの実装 __imAnalysisEdu（遅延）
stats-compare.js                  多国統計比較 IntMapStatsCompare。1 か国の時系列（`timeline`——国カードの「時系列グラフ」と
                                  Atlas `data.timeSeries` の行き先）もこの時系列表示。指標の系列と名前は wb-indicators.js
countries-ui.js                   Countries タブと国の詳細
country-figures.js                国の記録（countryStats）の値・単位・対象年・出典。書き手は setFigure/stampFigure、読み手は
                                  figure（基準単位＝ドル・人）で読む——カードの「(年)」も比較の単位もここから
companies-ui.js                   Companies タブ・比較ビュー・ダッシュボード
company-panel.js                  企業プロフィールのパネル（概要・財務・事業・拠点・進出国・組織・出典） IntMapCompanyPanel
company-facilities.js             選択中の企業の拠点を地図に描く（クラスタリング・6グループ・施設カード） IntMapCompanyFacilities
company-footprint.js              **企業の拠点の地図**——全企業の公表拠点を 1 枚に（data/companies/footprint.json）。グループ・業種の
                                  切り替え、表示範囲の企業と国の集計、`query()`（Atlas `data.companySites`）。カメラは動かさない。
                                  遅延（IntMapLazy `companyFootprint`） IntMapCompanyFootprint
company-ties.js                   **企業でつながる国**——同じ拠点を「本社の国 → 拠点の国」の組で読む（外国企業の割合・海外拠点の割合・
                                  世界の組）。相手国の塗りと大圏の線、`query()`（Atlas `data.companyTies`）。カメラは動かさない。
                                  遅延（IntMapLazy `companyTies`） IntMapCompanyTies
dash-extended.js                  ダッシュボードのキャッシュと拡張情報カード
widgets.js                        ウィジェット板の入口（export widgets）——
                                  HOST との接続と window.IntMapWidgets2 の公開契約だけを持つ
widget-core.js                    ウィジェット基盤の中核 IntMapWidgetCore ——
                                  定義レジストリ・WidgetContext・状態モデル（12状態）・
                                  DOM ツールキット（innerHTML 連結の経路が無い）・自前SVGアイコン・
                                  盤面で1本だけ動く共有ティッカー
widget-store.js                   保存と移行 IntMapWidgetStore —— intmap_widgets4 /
                                  intmap_widgets3 からの無損失移行（冪等）/ config 検証 /
                                  前回成功データの TTL キャッシュ
widget-scheduler.js               更新スケジューラ IntMapWidgetScheduler —— requestKey ごとに1要求・
                                  共有 Promise・TTL・stale-while-revalidate・abort・指数バックオフ・
                                  IntersectionObserver による可視性管理
widget-render.js                  レンダーキット IntMapWidgetRender —— カードが取りうる7つの形
                                  （値・時系列・一覧・地理・警報・記事・カレンダー＋進捗）
widget-defs-time.js               定義：時計・進捗・月・太陽・カレンダー・カウントダウン（全て局所計算）
widget-defs-data.js               定義：天気・大気/UV・地震・国・人口・祝日・知識・宇宙
widget-defs-markets.js            定義：為替・暗号資産・Fear&Greed・金銀・Bitcoin ネットワーク
widget-defs-space.js              定義：宇宙天気（太陽風・X 線フレア・NOAA スケール・SWPC 警報）と地球に近づく小惑星
widget-defs-map.js                定義：地図中心／縮尺／おすすめレイヤー、および IntMap 固有の
                                  9種（有効レイヤー・表示範囲の状況・地図上のニュース・保存地点の警報・
                                  国のウォッチ・見守る場所・経路・Atlas ブリーフィング・Chronos）
widget-layout.js                  盤面 IntMapWidgetLayout —— S/M/L グリッド・並べ替え（ポインタと
                                  キーボード）・スタック・カードメニュー・Undo・設定フォーム
widget-gallery.js                 追加ギャラリー IntMapWidgetGallery —— 検索・カテゴリ・実レンダラーの
                                  プレビュー・サイズ切替・追加前設定（プレビューは通信も権限要求もしない）
widget-smart.js                   Smart Stack IntMapWidgetSmart —— 文脈による決定論的な優先順位と
                                  「なぜ表示されたか」の説明、切替のちらつき防止
tool-panel.js                     計測／半径ツールのパネルと地図のコンテキストメニュー
popup-anchor.js                   地図上の場所に属するカードをその場所へ追従させる共通部品 anchorToLngLat（共有カメラ購読・裏側/画面外で隠す・ドラッグで追従を止める）
popup-placement.js                地名ポップアップをピンのどの側（右・左・上・下）に開くかを選ぶ部品（面積で数える重なり・端・画面上の操作部品を DOM から発見）
elevation-profile.js              標高断面のパネル
sims.js                           物理シミュレーションと太陽幾何（放射性物質拡散のパネル・地図・
                                  アニメーション／範囲人口／日照／鉄道の到達圏）
radiation-hindcast.js             放射性プルームの答え合わせ（2011 年の福島の実測沈着とモデルをセルごとに比べる指標・
                                  再グリッド・描画用のセルと比の色階。純粋関数で、検査・ビルダ・パネルが同じ計算を使う。
                                  外れの内訳の段（rungIds / rungOf：束の variants を段として読む）も。
                                  docs/RADIATION-MODEL.md §10・§10b）
radiation-model.js                放射性物質拡散のモデル本体（風の場の入れ子ネスト・高度別の風・
                                  ラグランジュ solve・沈着格子・区分・線量積分。任意の地域の入れ子
                                  midPlan と、時間変化する放出 release／releasePlan）。DOM も window も
                                  持たない純粋モジュールで、ページと worker が同じものを import
                                  する。数の出所は docs/RADIATION-MODEL.md（export const RAD）
ash-model.js                      火山灰の拡散モデル本体（Mastin の噴火源・Suzuki の鉛直分布・
                                  Ganser の落下速度・変形拡散・気圧面の風の入れ子ネスト・降灰と
                                  飛行高度帯ごとの濃度）。DOM も window も持たない（export const ASH）
ash-plume.js                      「いま噴火したら」火山灰のパネル・地図・露出（地名辞典の町・空港）
                                  window.IntMapAshPlume（遅延・火山カード・Tools ▾・Atlas から開く）
sim-datasets.js                   シミュレーションの出力を分析用データセットとして登録する 1 つの扉
                                  （出自は sim 名・版・引数・乱数の種）。import して使う
shakemap.js                       USGS ShakeMap——1つの地震の地震動そのもの（等値線・震度の面・
                                  範囲内の都市と人口・遅延取得）window.IntMapShakeMap
quake-history.js                  **この場所の地震の記録**のカードと地図——USGS ComCat が持つ半径内・下限以上の全地震を
                                  記録の始まりから（件数・最大・年 × 規模の図・年代ごとの最小規模・大きい順 10 件・開いた地震の
                                  順位と前回）。地図の円は**マスタークロックの瞬間までの記録**で、色はその瞬間から何年前か。
                                  「この瞬間の地図にする」で時計をその地震の瞬間へ。扉は js/wb-layers.js（地震のポップアップ・
                                  命令 `quakehistory.open`・`?qh=`）と地点カード。遅延取得（IntMapLazy の quakeHistory）
                                  window.IntMapQuakeHistory
quake-history-core.js             その事実の全部（純粋なモジュール）——FDSN の要求（地点は整数度に丸め、半径をその分広げる）・
                                  件数を先に訊いて下限を上げる規則（一度に 3,000 件）・端末での正確な円・最大・順位・年代・
                                  時刻 T までの記録・`?qh=`。node が実際の ComCat の答えで同じ関数を評価する
world-flows.js                    **世界とのつながり**のカードと地図の弧——1 つの国が人（UN DESA の移民ストック）・データ（海底ケーブル系統）・
                                  航空路（OpenFlights 2014）でどの国とつながるかを、時計の瞬間以前に成り立つ最も新しい記録で（値が述べる時点と比べる）。「モノ」は貿易フロー
                                  レイヤーを同じ国で開く扉。扉は Tools・地点カードの国の行・`?wf=`・Atlas `data.worldFlows`。遅延チャンク（§7.3j）
world-flows-core.js               その事実の全部（純粋なモジュール）——国の表と照合・時刻の規則・3 つの読み方・合計と割合・弧（大圏の経度を連続に）
evidence-graph.js               **数値の出自の長期グラフ**（純粋）— 元の事実（source・版は追記）と IntMap/AI が作った派生（derived・入力の版と計算を固定）を分け、`trace`／`impact`／`staleness`／`wouldStale` で元データ〜回答の数値を遡り、更新の影響先を調べる。
evidence-graph-record.js        Evidence Graph の記録係 — GIS データセット（`bindGis`）と Atlas 回答の数値（`recordAnswer`、`graphRef` 経由で GIS 鎖へ）。モデルが書いた URL/id は節を作らない。
evidence-graph-deliver.js       成果物が**実際に何を持つか**を事実として出す（純粋）— 各列が何行に値を持つか・数値ごとの独立した出典数（同一ホストは 1）。判断は別モデルの goal verifier（`observe`）。
evidence-graph-sync.js          Evidence Graph のアカウントの写し — `evidence_graph_nodes` へ pull→push（`pending/ackPending`）。同意はノート同期と同じ。
data-impact.js                  **上流の更新 → 作り直す分析の特定と再実行**（純粋）— 観測した版を Evidence Graph の現在版と突き合わせ（`diffObserved`）、動かす前に影響先を上流順に出し（`planRefresh`・`rerun` / `review`）、版を進めて `staleness` と過不足を照合（`applyUpdates`）、呼び出し側の runner で 1 回だけ上流順に再実行（`executePlan`・失敗の下流は blocked）。
world-graph-store.js            **永続の世界グラフの読み口**（遅延・純粋）— Supabase の `world_graph_*`（対象・型付きの辺・値）を、世界オブジェクトの索引と同じ型
                                  （`geo.worldObject`）で `atlas-world-objects.js` の索引へ入れる（`fetchSubgraph` / `findPersisted` / `nearPersisted` / `freshness`〔フィードの最終確認〕）。結ぶのは識別子（`ids`）で綴りではない。
                                  データベースが答えなかったことは `unavailable` / `failed` で返し、空のグラフとは区別する。能力 `research.object` / `research.related` が読む
card-clearance.js                 カードが覆わない部分に地図を収める余白（fitBounds の padding）。js/news-story.js と js/quake-history.js も同じ規則を閉包に持つ
aftershock.js                     **余震の見通し**のカードと地図——M5 以上の地震について、今後 1 日〜1 年に各規模の余震が起きる確率と
                                  回数の 95% の範囲、根拠（区分・一般パラメータ・事後分布）、累積余震と予想の図、USGS 自身の予測（あれば）、
                                  実績。マスタークロックが見通しの時点で、終わった期間は答え合わせ。扉は js/wb-layers.js
                                  （地震のポップアップ・命令 `aftershock.open`・`?as=`）。遅延取得（IntMapLazy の aftershock）
                                  window.IntMapAftershock
aftershock-core.js                そのモデルの全部（純粋なモジュール）——Reasenberg & Jones (1989) に USGS の一般パラメータ
                                  （Page et al. 2016・García et al. 2012 の区分）を事前分布とする a・p・c の格子ベイズ更新、時間変化する
                                  検知限界と系列からの推定（最大曲率法＋0.2）、余震域、固定日数の期間（1・7・31・366 日）、ポアソン混合の
                                  確率と範囲、答え合わせと注記、同梱の答え合わせによる実測の被覆率、USGS の oaf 製品の読み。node が実際の ComCat の答えで評価する
seismic.js                        地震波シミュレータ（477 KB）
seismic-events.js                 過去の地震——公表された震源パラメータ
seismic-site.js                   場址項は周波数の関数である window.IntMapSiteAmp
seismic-subfault.js               破壊は1枚のすべる矩形ではない window.IntMapSubfault
earth-structure.js                この地震は何で、その下に何があるか window.IntMapEarth
fault-geometry.js                 描かれた輪郭は断層面の投影である window.IntMapFaultGeom
vs30-mask.js                      同梱の場址項 window.IntMapVs30
tsunami.js                        津波の伝播 window.IntMapTsunami
terrain-water.js                  地形の編集と水の流れ（194 KB）
water-dynamics.js                 水は届くまでに時間がかかる window.IntMapWaterDynamics
insolation.js                     地形の影と日照時間のエンジン
viewshed.js                       電波・通信圏／見通し線——同じ可視領域の2つの解析
volume3d.js                       Measure ▸ 3-D 体積——実スケールの箱が空中に立つ
river-course.js                   どの区間が同じ川か window.IntMapRiverCourse
drone-nav.js                      ドローン航法——地形を見た飛行計画
drone-ops.js                      ドローンの運航条件 window.IntMapDroneOps
routing.js                        車／徒歩／自転車／公共交通の経路計算と地図描画 IntMapRouting
routing-store.js                  経路の唯一の状態 window.IntMapRouteStore（Atlas とパネルが共有）
routing-providers.js              各ルーターが実際にできること window.IntMapRouteProviders
routing-geocode.js                地点の候補検索・順位付け window.IntMapRouteGeocode
                                  （⚠ 1秒1件の床は #R489 で `nominatim-gate.js` へ移した＝共有の1つ）
nominatim-gate.js                 **Nominatim の前に立つ唯一のキュー**（#R489）— 公開エンドポイントの
                                  「1秒1リクエスト」を**アプリ全体で1つの counter** として守る。
                                  `reserve({drop:true})` は打鍵経路（古い問い合わせは捨てる・#R298 のまま）、
                                  `wait()` は一括経路（14件は**並ぶ**）。取得はしない＝枠を配るだけ
                                  window.IntMapNominatimGate ＋ ES import の両方（同一インスタンス）
routing-cards.js                  経路候補カード／手順／区間の共通描画 window.IntMapRouteCards
routing-export.js                 GPX・GeoJSON・共有状態 window.IntMapRouteExport
photo-geo.js                      写真の撮影地点探索パネル（Tools ▾ ▸ Photo location・遅延取得）window.IntMapPhotoGeo
photo-geo-terrain.js              写真照合用の地形——terrarium DEM を局所ラスタへ、方位別の稜線仰角
photo-geo-skyline.js              写真から空と山の境界を抽出（画像適応しきい値＋動的計画法・与えられた境界の画素吸着）
photo-geo-vision.js               視覚モデルに稜線を訊く（schema・返答の検証・折れ線→案内線・送信の同意と表明）window.IntMapPhotoVision
photo-geo-match.js                カメラモデルと稜線の一致度・方位探索・判定
photo-geo-search.js               矩形の走査（粗→細）・候補の抑制・見積り
photo-geo-exif.js                 EXIF の向き・焦点距離・GPS（GPS は結果に使わず表示のみ）
routing-ui.js                     経路パネル（Tools ▾ ▸ Directions・遅延取得）window.IntMapRouteUI
routing-ops.js                    経路の分析 window.IntMapRoutingOps。線に沿った標本と点包含・今日の国境の読みは
                                  モジュール直下で export し、journey-through-time.js が同じ 1 つを使う
routing-errors.js                 経路の失敗の分類（15コード・再試行可否・fallback可否）window.IntMapRouteErrors
routing-time.js                   計画の時刻（Chronos）と案内の時刻（壁時計）の区別 window.IntMapRouteClock
routing-traffic.js                交通情報つき provider のアダプタ（routing-relay 経由）window.IntMapRouteTraffic
transit-catalogue.js              発見した公開時刻表のカタログ（data/transit-feed-catalogue.json）を地点で引く純関数——ここに何があり、使えないものは何が理由か
transit-constraints.js            到着期限・交通手段・アクセス徒歩距離の共通判定
transit-feeds.js                  自前の時刻表の台帳——使ってよい feed とそのライセンス・出典（商用可のものだけ）・Transitous の既定オフ
transit-gtfs-schedule.js          GTFS の秒・乗降コード・頻度窓を取り込みと時刻表生成で共通に読む
transit-gtfs-shapes.js            GTFS 形状の順序・停留所との対応・乗車区間の切り出し。時刻表と GIS 取り込みが共有する
transit-gtfs-transfers.js         GTFS の停留所・路線・便別の乗換規則を方向ごとに照合する
transit-licence.js                時刻表の許諾リンクを許諾の文法で分類（CC の BY/SA/NC/ND・CC0・各国の公開許諾）——商用可の手がかり／不可／記載なし／未読
transit-clock.js                  GTFS の運行秒と利用者の壁時計入力を実時刻へ変換する共通処理
transit-raptor.js                 時刻表ベースの経路探索と到達圏（RAPTOR）。純関数・定期運行と見積りを分けて返す
transit-planner.js                上の読込と応答の形（MOTIS 形の旅程・到達圏ポリゴン・国境通過）window.IntMapTransitTimetable（遅延取得）
navigation.js                     案内の進行役（GPS→照合→進捗→再探索）window.IntMapNavigation
navigation-store.js               案内の状態機械（10状態・遷移表）window.IntMapNavStore
navigation-match.js               GPS の受け入れ判定と経路への射影 window.IntMapNavMatch
navigation-guidance.js            残り・次の操作・逸脱・到着・音声の時期 window.IntMapNavGuide
navigation-camera.js              案内中のカメラ（追従・北上・全体・手動解除）window.IntMapNavCamera
navigation-voice.js               音声案内（9言語・off/alerts/guidance）window.IntMapNavVoice
navigation-sim.js                 位置シミュレータ（検証用・決定的）window.IntMapNavSim
navigation-ui.js                  案内専用 UI（上の指示カードと下の ETA バー）window.IntMapNavUI
```

### 3.9 `js/` — 宇宙・空

```
space-approach.js                 宇宙への入口——ズームの床のジェスチャー・ゲージ・window.IntMapSpace のファサード
space.js                          宇宙エクスプローラ本体（床でのジェスチャーが始まった／Atlas が開いたときに取る）
space-bodies.js                   ほかに何があるか（探査機・小惑星・太陽系外）window.IntMapSpaceBodies
space-cosmos.js                   太陽系の外へ出る距離の梯子 window.IntMapCosmos
space-events.js                   天文現象 window.IntMapSpaceEvents
space-almanac.js                  ある地点・ある夜の空 window.IntMapAlmanac——日の出入りと薄明・月の出入りと月相・見える惑星と等級・
                                  活動中の流星群（極大は IMO の太陽黄経から年ごとに計算）・その地点から見える次の食
space-eclipse-path.js             日食の地表の通過帯 window.IntMapEclipsePath——影の軸と本影・半影の円錐を WGS-84 と交わらせ、
                                  中心線・本影の帯・半影の限界と地点ごとの局所状況（ΔT・光行差を入れて TT で計算）
sky-almanac.js                    「今夜の空」パネル window.IntMapSkyAlmanac——太陽・月・惑星・流星群・衛星の通過・食を 1 地点で
space-sky.js                      地球の背後の実際の星空 window.IntMapSky。暗い星（四角の点）は WebGL の 1 回の描画で塗り、
                                  明るい星の暈・円盤と月・太陽だけを canvas に描く（WebGL が無ければ全部 canvas）。
                                  WebGL の canvas は #space-stars としてそのまま表示し、毎フレーム複写しない
star-catalogue.js                 data/stars.bin の読み手と復号器（1本）——星空とエクスプローラが共有
ephemeris.js                      惑星の実位置 window.IntMapEphemeris
night-sky.js                      地上の1点から見た空 window.IntMapNightSky
satellites-live.js                ライブ衛星 window.IntMapSatellites
satellite-detail.js               ライブ衛星——クリックの先の詳細カード
orbit-points.js                   衛星が実際にいる場所——軌道上の点
aircraft-detail.js                ライブ航空機——クリックの先の詳細カード
aviation-live.js                  ライブ航空機レイヤーの制御役 window.IntMapAviation——取得・LOD・picking・選択
aircraft-points.js                航空機が実際にいる場所——数万機を1描画呼び出しで描く GPU 点群
plane-glyph.js                    飛行機マークの正本——頂点18のプランフォームを両エンジンが読む
lifted-projection.js              高度つきの点の GLSL（projectLifted）——衛星・航空機・3-D 体積のカスタム層が共有。
                                  球には m、平面には Mercator 単位を渡す（globe のクロスフェード中は両方）
aviation-codec.js                 IMAV/1 バイナリ形式の正本（encode/decode）。_shared/ へ写して server と共有
aviation-model.js                 provider 正規化・出典・タイル格子の正本。同じく _shared/ へ写す
```

### 3.10 `js/` — シェル・アカウント・その他

```
mobile-ui.js                      モバイル UI とレスポンシブのシェル——シートの頭（検索欄・Chronos）・操作グループ・
                                  画面の貸し出し・凡例チップを頁へ配線する
mobile-sheet.js                   **携帯のシート 1 枚の部品**——4 つの段（hidden/min/half/full）と離したときの行き先・
                                  指の速度で始まるばね（CSS linear() と JS easing は同じ曲線）・画面の貸し出し
                                  （既存の要素を開いている間だけシートに貸す）・凡例トレイ・中心点読み取りの設定
installable-app.js                **インストールされたアプリとしての頁側**——設定の「アプリとして追加」
                                  （Chromium の beforeinstallprompt を保持して押されたら出す／iOS は共有シートの
                                  手順文／どちらも無ければ出さない）、オフライン通知（Service Worker に
                                  「この文書は殻から開いたか」を訊く・復帰したら再読み込みを促す）、
                                  アプリ内テーマに合わせた theme-color
mobile-map-input.js               **指が地図に届く経路 1 面**——長押し（コンテキストメニュー）／中央クロス
                                  ヘア／中心の座標・標高・レイヤー値の読み出し／「地点を追加」ピル。
                                  `js/app-body.js` から**まるごと**出したもので、幾何（#R16 の「シートに
                                  覆われていない領域の中心」・#R12 の視覚中心の unproject・12 px / 550 ms の
                                  閾値）は本文そのまま。⚠ 出した理由は `tests/r168 #8` / `tests/carto-basemap-checks.test.mjs #R479 ⑧` の
                                  shell 予算——**天井は上げず、同量以上を外へ出す**（#R195/#R196 の規則）。
                                  ⚠ **マウント点は2つ**（`longPress()` は地図イベント配線から、
                                  `crosshair()` はブロックが在った位置から）——どちらもリスナーの登録順が
                                  観測可能なので、1つにまとめると片方が動く。
window-manager.js                 浮遊パネルのドラッグ／リサイズ／ドック（重なり順は ui-stack.js に委ねる）
ui-stack.js                       **重なり順の持ち主** window.IntMapStack（ui-layer-owner）。浮遊ウィンドウ同士の
                                  順（`order`＝旧 `bringToFront`）と「いま使っているパネル」の `.im-front`／
                                  `body.im-float-front` を 1 本の capture リスナーで決める。帯の端は css/intmap.css の
                                  `--z-window` / `--z-shell-front` / `--z-front` を**読む**（数を持たない）。`z(name,step)` は
                                  実行時に組む style 用の層式、`clipOf(el)` は #823 の形（祖先の overflow による切り取り）の計測。
ui-device.js                      **画面配置と端末の持ち主** window.IntMapDevice（ui-layer-owner）。電話/デスクトップの
                                  境界 `(max-width:768px)` を js/ で唯一書く場所（`compact()`＝`isMobile()`、注入 CSS は
                                  `media()` / `COMPACT`）、コスト用の `phoneBudget()`（旧 `_imPhoneClass` の本体）、
                                  形の `kind()`（phone / phone-landscape / tablet / desktop）。`<body>` に `im-compact`・
                                  `im-dev-*`・`im-portrait`/`im-landscape` を保つ。
workspace.js                      浮遊ウィンドウのワークスペースモード（デスクトップ）
session-recovery.js               タブが再読み込みされたとき、最後に確定した地図と作業内容を戻すための保存と復元
session-tabs.js                   タブバーと、その裏の OS 登録と、両方を復元するセッション
keyboard-shortcuts.js             キーボードと、それを一覧するカード。Ctrl/⌘+K（コマンドパレット）と OS コマンド `ui.palette`
command-palette.js                **コマンドパレット**（Ctrl/⌘+K）——操作（コントロールに結ばれた OS コマンド・題を宣言した OS コマンド・
                                  ツールバー）・レイヤーの登録簿・端末上の地名・企業・作例とツアーを 1 つの欄で探し、各持ち主の
                                  経路で実行する。最後の行は Atlas。Atlas `panel.palette`。必要になったときに読む
layer-row-label.js                レイヤー登録簿の 1 行が読者に見せる名前（Atlas とコマンドパレットが同じ読み方をする）
onboarding.js                     ガイドツアーへの入口（`_imStartDemo`。ツアー本体は tour-player.js）・進捗コントロール
sidebar-style.js                  左サイドバーの材質（不透明／フロスト2種）と、フロスト時にカメラへ渡す左 inset
search-geocode.js                 検索欄——問い合わせの前処理・ジオコーディング・結果カード・打鍵ごとの候補と最後の行の「Atlas に聞く」（全端末）。`goToLocal`（端末上の 1 行へ同じ飛び方で）
where-when.js                     **「どこ＋いつ」の読み方**（1 つ）——「京都 1600」「Berlin May 1945」「慶長5年 京都」を場所と時刻に分ける構文解析
                                  （紀元の語と月名は `Intl`・和暦は ICU の japanese 暦）、場所を同梱の地名辞書・歴史都市名・Pleiades から引き、
                                  マスタークロックへ合わせる（`applyWhen`）。検索欄・コマンドパレット・Atlas `time.whereWhen` が使う。使うときに読む
atlas-where-when.js               Atlas `time.whereWhen` の実行——where-when.js の `interpret` の行から、選んだ行へ飛んで時計を合わせるか、
                                  複数の候補を番号つきで返す（何も動かさない）。atlas-cap-time.js が初めて使うときに読む
atlas-text-map.js                 Atlas `time.textMap` の実行——読者の文章（このメッセージ・以前のメッセージ・テキスト添付）に Atlas が読んだ地名と
                                  「いつ」の語句が**本当にあるか**を照合し、語句を暦で読めれば暦の読みを採り（漢数字・「とせ」も）、文が述べる時点に
                                  だけ時計を合わせ、地名を `map.compose` の `era` で置く。atlas-cap-time.js が初めて使うときに読む
wiki-lookup.js                    地物の Wikipedia 記事を**照会用の欄**（wikidata・name:<言語>・name:en…）から引く。表示用の `name`
                                  （多言語を並べた表記）は最後に、1 つの名前のときだけ。地名ポップアップの Wikipedia ボタンが使う
place-dossier.js                  **地点カード**（地点プロファイル／いま、ここ）——1 地点について地図が持つもの（名前と行政区分・国・
                                  標高・表示中レイヤーの値・現地時刻と日の出入り）と、いまそこで起きていること（天気・300 km 以内の
                                  地震と出来事・かつての名前）を 1 つの記録にし、1 枚のカードと地図の点に描く。起点（地図の地点／
                                  端末の現在地／共有された地点）が何を端末の外へ送るかを決める——端末と共有は 0.1° に丸めた地点だけ。
                                  Atlas `research.placeProfile` と `research.hereNow` は同じ記録を返す。外から呼ばれる名前は
                                  `openPlaceDossier`（地図の地点）・`openHereNow`（端末／共有、「いま」が先頭）・`bootFromUrl`（`?here=1`）・
                                  `viewPlaceName`（地図の中心を地図の縮尺で名指す。あの頃といまのカードが読む）
                                  （docs/architecture/07-map.md §7.3f）
place-history.js                  **この場所の歴史**——1 地点をどの政体がいつからいつまで治めていたかの縦の年表と、その下の第 1 層の
                                  地方区分。行は time-borders.js / time-admin1.js の `placeRecords`（扉の `contains`）が述べるものだけで、
                                  端は種類つき（stated・reach・handover・rename・sheet・review／derived・unstated・undocumented・open）。
                                  地点カードの節と Atlas `time.placeHistory` が同じ記録を描く。行を押すと Chronos をその時代へ
                                  （docs/architecture/07-map.md §7.3f）。地点カードと Atlas が最初に要るときに取りに行く。
                                  中心で地図が変わる時点（`changesOf`・`stepFrom`・`nowAt`・`changeText`）も持ち、time-thumb.js と
                                  Atlas `time.stepHere` が読む
time-thumb.js                     **親指の時計**——携帯のシートの頭の時計（`#m-clock`）を横になぞるとレールになり、地図を全面に出したまま
                                  年が動く（chronos.js `writeRailPos`）。吹き出しが時刻と地図の中心を治める政体・区分を述べ、中心で地図が
                                  変わる時点で止まる。矢印キーで前後の変化へ。mobile-ui.js が最初のタッチで取りに行く
                                  （docs/architecture/09-mobile.md §9.5）
journey-through-time.js           **時をまたぐ道のり**——1 本の線（地点間の大圏、または計算した経路）を複数の時点で訊く。各時点で
                                  time-borders.js `collectionAt` が描く政体を線に沿って順に、区間ごとの km・越境点・海と記録の無い陸地と、
                                  一部の時点でだけ通る政体。Atlas `time.journey`（1 時点を政体ごとの色で地図に描く）と経路パネルの
                                  「その年の国境」が読む。最初に要るときに取りに行く
territory-change.js               **持ち主が変わった土地**——1 つの範囲で 2 つの時点を比べ、各記録がセル（既定は約 100 万個）の中心に描く
                                  政体が変わった土地を、受け取った政体の色で地図に描く。移動ごとの km²・元と新しい持ち主に占める割合・
                                  かけらの数。同一性は CShapes の国家コード→Wikidata→名前の順で、同じコードの改名は一覧だけ、括弧の
                                  保有者が変わったもの（Korea (Japan)）は描く。片方だけが描く土地は記録の端として分ける。記録の継ぎ目で共通の
                                  識別子が無く名前も違う組は nameOnly（合計外・既定で塗らない）、主張の重なりの始まり・終わりは overlaps（合計外）、
                                  別の記録が同じ境界を 0.2° 未満ずらして描いた帯は borderDrawing。張る前の費用の見積もり estimate（estimateOnly）。Atlas
                                  `time.territoryChange` が最初に要るときに取りに行く。史実照合は scripts/territory-change.mjs --sites
polity-arc.js                     **政体の盛衰**——1 つの政体を全時代にわたって読む。地図がその名前で描き始めた年・描き終えた年（端が政体のものか
                                  記録の切り替わりかを区別）、描かれた面積の推移のグラフ（区間ごとに描いた記録の色・記録の継ぎ目の破線）、最大の
                                  描画面積の年、記録上の別の名前（同じ Wikidata 項目・地図上の同じ名前）。グラフを押すと時計がその年へ、「一生を再生」は
                                  形が変わる年だけをタイムラプスで。索引は data/polity-arcs.json。入口は Chronos パネル・この場所の歴史の各行・
                                  Atlas `time.polityArc`（docs/architecture/07-map.md §7.4c）。同じ読み手（describe・valueAt・related・chartSvg・largest）で
                                  政体の盛衰の静的な入口ページ（scripts/polity-pages.mjs、§8.6.4）も書かれる
population-grid.js                **値を持つ人口の格子**——WorldPop 1 km（2000〜2020・CC BY 4.0）を WorldPop の ArcGIS 画像サービスから
                                  窓ごとに GeoTIFF で読み、各セルの人数をその 30″ セルの地面の面積（`js/gis-raster.js` pixelAreaKm2）で割って
                                  **人/km²** にする（区域集計の areaIntegral がそのまま「範囲の人口」になる）。年・セル寸法・最大画像寸法は
                                  サービス自身の記述から読む。登録は `js/map-ui.js` の `population` 行（描画は持たず、取得だけ）。
family-history.js                 **家族史と国境**——読者の家族（手入力、または GEDCOM の読み込み）の各出来事を、その日・その場所で
                                  歴史の記録が描く政体と第 1 級区分で読み（日付が年・月だけなら幅の中の変化も）、各人物の生涯のあいだの
                                  政体の変化を数える（記録の切り替わり・同じ政体の別の行・重なり・継ぎ目は数えない）。地名は端末の地名辞典と
                                  歴史都市名・Pleiades（その日付に記録が述べる名前だけ）に訊き、地名の残りの部分（国・第 1 級区分を識別子で）と矛盾せず 1 つに
                                  決まるときだけ置く。LDS の儀式は出来事にしない。このブラウザにだけ保存し、GEDCOM 5.5.1（UTF-8）への書き出しも端末内。入口は Chronos パネル・
                                  Atlas `time.lifeAtPlace`（docs/architecture/07-map.md §7.4d）。最初に要るときに取りに行く
gedcom.js                         **GEDCOM（5.5.1 / 7.0）の読み手と書き手**——文字コード（BOM・CHAR。復号は厳格。ANSEL は ASCII の範囲だけ）、LDS の儀式を除外、`writeGedcom`（5.5.1・UTF-8・CRLF）、記録の木、
                                  DATE か PLAC を持つ構造を出来事として、座標（PLAC.MAP）、家族の出来事を両配偶者へ。日付は文法どおりに
                                  日の幅へ（ユリウス暦・フランス革命暦・ユダヤ暦を換算）。family-history.js が読む
events-near.js                    範囲 × 期間の地震と出来事の**読み手 1 つ**——USGS の M2.5 以上・7 日のフィードをセッション内で 1 回
                                  取得して共有し、`news_events` の窓をページ送りで読み、どちらも位置を送らずに端末で範囲を絞る。
                                  状態の語彙（`ok` / `none` / `unavailable`＋理由）の正本。地点カード・place-watch.js・
                                  Atlas の research.related / impact / 実世界オブジェクトが読む
here-entry.js                     検索欄の空の状態の先頭に「いま、ここ」「写真の場所」の 2 行を出す（search-geocode.js が
                                  作例ギャラリーと一緒に読む）。同じ行（entryRow）を start-home.js も持つ。写真は押した瞬間にファイル選択を開く
start-home.js                     **携帯のシートのホーム**——タブを選んでいないシートの先頭に、いまいる場所・「いまの地球」（ライブの
                                  レイヤーのスイッチ。時間の宣言・パネルの畳み・組まれた行から導く）・この日の歴史地図と作例・
                                  ホーム画面への追加を置き、ウィジェットボードを同じスクロールの下に借りる。シートを掴むか min より上で
                                  止まったときに mobile-ui.js が読む（起動では読まない）。幅が広がるとボードを返す
share-inbox.js                    **共有で開く**——共有シート（manifest の share_target → sw.js が受けて `?share=<id>`）・写真の
                                  場所・Atlas `view.openShared` が渡したものを地図で開く。写真はカメラの記録（EXIF の位置と撮影時刻、
                                  photo-geo-exif.js）からピン・地点カード（「いま」が先頭）・撮影日の地図。位置の無い写真は稜線照合（photo-geo.js）へ。
                                  地図のリンク（Google／Apple／OSM／geo:／座標）は地点、名前だけのリンクと文は検索、短縮リンクはそう言う
host-door.js                      app-body.js の IM_HOST を、URL や委譲されたタップで開く遅延モジュール（share-inbox.js・place-dossier.js・
host-slice.js                     工場へ IM_HOST 丸ごとではなく、読むメンバーだけの生きた窓 hostSlice(IM_HOST, [名前])（その一覧が依存契約）
                                  here-entry.js）へ渡す葉（import なし）
compare.js                        並べて／スワイプで比べる地図 IntMapCompare。**独自の時計**（`makeClock('compare')`）を持ち、
                                  「メイン地図の時刻に従う／独自の時刻」を切り替える。選んだ層はその時計で時間カーネルの規則に
                                  判定され、歴史国境はその瞬間の記録（time-borders.js `collectionAt`）。読み手には
                                  `compareTime`（import）で状態・設定・共有リンク値を渡す（Atlas `time.compare`・#v= の `ct=`）。
                                  **スワイプ**（あの頃といま・`thenNow`）はウィンドウの地図を #map の隣へ移し、分割線で切る
                                  （#v= の `cmp=s<位置>`・Atlas `time.thenNow`・Chronos の「あの頃といま」は news-timeline.js）
playground.js                     Playground (beta)（export playground・遅延）
pandemic-model.js                 パンデミック・シミュレーターの**数理**——種を取る確率的 SEIR メタ個体群エンジン
                                  （DOM も window も Math.random も持たないので node が直に回せる。
                                  疾患プリセットもここのデータ。描画と UI は playground.js）
pandemic-world.js                 パンデミックの**世界**——どの行が人の住む場所か・人口・接続（#R754）
                                  （Natural Earth ＋ 4 表を 1 つの世界にまとめる。パネルと Atlas の
                                  能力が**同じ物**を受け取るので、両者は同じ流行を見る。2 段階で、
                                  行は即座・`ready` は表が settle してから＝走らせてよい時刻）
pandemic-atlas.js                 パンデミックを Atlas から駆動する口 IntMapPandemicAtlas（#R754）
                                  （run＝計算して状態を返す／draw＝その日を地図へ。計算と描画が
                                  別の能力なのは観測器の都合＝#R743。`painted()` は自分の canvas を
                                  読み、js/atlas-capabilities.js の観測器がそれを訊く）
flight-sim.js                     フライトシミュレーター IntMapFlightSim（238 KB）
street-view.js                    ストリートビューのパネルと実カバレッジ IntMapStreetView
community.js                      コミュニティのフィード
community-board.js                コミュニティ板——一覧・カード・投稿・地図層
feedback.js                       フィードバックとバグ報告のモーダル。送信先は Edge Function `reader-reports`
                                  （表へ直接は書かない・anon-write-guard）
client-error-report.js            未処理の例外を IntMap 自身の記録へ送る（本番のオリジンからだけ・同じ欠陥は
                                  1 ページ読み込みで 1 回・最大 10 件）。洗い方は
                                  `supabase/functions/_shared/client-error-shape.js` と共有（client-error-log）
usage-counts.js                   匿名の利用統計——ページ読み込みごとの件数（表示・流入元のホスト名・utm・言語・
                                  端末・オンにしたレイヤー・使われた機能・Atlas への質問の回数）を、隠れるときに
                                  sendBeacon で usage-count へ送る。DNT / GPC / 設定オフ / ローカルでは送らない。
                                  何を数えてよいかは `supabase/functions/usage-count/shape.js` と共有
                                  （anonymous-usage-counts）
connection-watch.js               **このページが実際に通信した相手**をブラウザ自身の報告から記録する（起動経路）——Resource Timing
                                  （`buffered`）・WebSocket（コンストラクタを 1 回だけ包む）・CSP が拒否したもの（`securitypolicyviolation`）・
                                  バックグラウンド処理の要求（`sw.js` が `connections-seen` で届ける）。URL は持たずスキームとホストだけ。
                                  設定 ▸ プライバシーのボタンの 1 つのリスナもここ（security-next）
connections-panel.js              **「このページの通信」**——記録した各ホストを `data/connection-ledger.json`（出口の台帳から導出）と突き合わせ、
                                  送るもの別にまとめ、台帳に名前の無いもの・台帳と食い違うもの・CSP が拒否したものと、この一覧に見えないものを
                                  述べる。ライブ更新・JSON の書き出し。Atlas `system.connections` も同じ `describe` を読む。オンデマンド
device-storage-panel.js           **「この端末に保存されているもの」**——ブラウザが持つもの（localStorage・sessionStorage・IndexedDB・
                                  Cache Storage・Cookie・容量の見積り）を尋ね、各項目を `data/device-storage-ledger.json` と突き合わせて
                                  種類別（ログインとキー → 作ったもの → 操作の記録 → 設定 → 写しと内部の記録）に並べる。中身は表示も書き出しも
                                  しない。1 件ずつ・「この端末から消去」（台帳が名指すものだけ）で消せる。照合の規則 `globMatch` は台帳の
                                  生成器も使う。Atlas `system.deviceStorage` も同じ `describe` を読む。オンデマンド（wave4-security）
auth-ui.js                        アカウント・認証・Supabase のブート
account-data.js                  「あなたのデータ」——アカウントが保持するものの目録（account_data_inventory）と完全な書き出し
                                  （export_account_data・JSON 1 ファイル）。どの表かは DB が発見する（削除と同じ走査）——このファイルは
                                  表の名前を 1 つも持たない。オンデマンド（account-data-center）
my-places.js                      マイプレイス——アカウントに保存した場所（save_place が唯一の入口・同じ位置は 1 件）。表示はセッションの
                                  ピン（HOST.addPin）を使う。アカウントのシート・ピンのポップアップ・Atlas から。オンデマンド（my-places）。
                                  保存した地図（save_view・共有リンクのフラグメントを codec に書き直させて保存し、IntMapBookmark.restore で開く）と、
                                  コレクションごとの公開の操作もこのシート（collection-workspace）。このシートが**ライブラリ**——保存した場所・
                                  地図・マイマップ・ツアー・Atlas の回答を種類の札つきで 1 つの一覧に並べ、各行から開く（複数段は授業モードで
                                  再生）・ワークシート印刷・コレクションへ移す。「この端末」の節はアカウントに未保存のマイマップ・作成中の
                                  ツアー・Atlas の一時ツアーを持ち主に訊いて並べ、「アカウントに保存」する（map-document-unify）。保存は
                                  地図ドキュメントを save_view に渡す（1 枚の地図は従来どおりの 4 引数、段のあるものは kind と steps つき）
shared-collection.js              公開コレクション——publish_collection / 公開の停止（所有者の DELETE）/ 公開の読み取り shared_collection(token) /
                                  自分のアカウントへの写し copy_shared_collection と、`?collection=<token>` で開いたページのカード（場所をピンで、
                                  地図を一覧で。複数段の地図＝ツアーは授業モードで再生）。auth-ui.js がそのページでだけ読み込む。オンデマンド（collection-workspace）。
                                  掲載中ならカードに作成者・紹介文・保存された数・元にした地図と報告、アプリ内から開く openShared（community-maps）
community-class-door.js           サーバだけが呼べる 3 つの扉（community_maps・class_set_open・class_set_submit）へのブラウザの唯一の道——community-class Edge Function を呼び、supabase-js の { data, error } の形で返す。直の RPC へは戻らない（security-review-nov）
community-maps.js                 みんなの地図——読者が掲載した公開コレクションの目録（community_maps を community-class Edge Function 経由で・語／並び／地図の表示範囲・続きは前ページのカーソル `next` で keyset 送り）・
                                  地図で開く（shared-collection.js openShared）・ライブラリの掲載の箱（list_community_map / unlist・保存された数）・
                                  公開カードの掲載欄と報告（report_community_map）・管理者の報告一覧と外す／戻す／却下。markup を書かない。オンデマンド
place-watch.js                    見守る場所——保存した場所の周辺の地震（USGS）・気象警報（警報レイヤー自身の記録）・火山の警戒レベル
                                  （volcano-intel）・独立した複数媒体が報じた出来事（news_events）を、IntMap を開いている間 10 分ごとに
                                  読み、新しいものをトースト 1 回とアカウントボタンの印で知らせ、ダイジェストのシートに出す。判定は
                                  supabase/functions/_shared/place-watch.js（AI なし・サーバー実行なし）。ログイン後に auth-ui.js が
                                  動的 import で起動する。オンデマンド（watch-places）
my-map.js                         **マイマップ**（window.IntMapMyMap・遅延 `myMap`）——読者が描くピン・線・範囲と名前・メモ・色。
                                  このブラウザの文庫（localStorage `intmap_mymaps`・複数の地図）、地図の状態の `mymap` 欄の持ち主
                                  （共有リンクの `&mm=`・自分の地図は手元の写しが勝ち、他人の地図は読み取り専用で表示し保存できる）、
                                  計測は計測ツールの関数（HOST.ringArea・distTXT/areaTXT）、分析はデータセット（provenance kind
                                  `sketch`）、書き出しは js/gis-export.js（GeoJSON / GeoPackage）、地図上のピン・図形・半径円を移す。
                                  Tools ▾・Atlas `map.myMap`・オブジェクト一覧から
my-map-doc.js                     マイマップの**文書（純関数）**——地物の形と検証（頂点は入るときに 1e-6° へ丸める）、リンク形
                                  （Encoded Polyline・信用せず読み直し、読めない地物は数える）、描く形（大円を 0.1° 以下の断片に・
                                  日付変更線で切る・極を囲む範囲は描かない）、GeoJSON の FeatureCollection
data-studio.js                    **データスタジオ**（window に公開しない。入口は全部 `import('./data-studio.js')` → `studio(HOST)`）——読者の表（CSV・TSV・Excel・貼り付け・
                                  Atlas の添付）を地図のファイルの扉（GeoJSONUpload.handle）で読み、場所の列で国（Natural Earth 1:50m に
                                  gis-ops の join）または都市（GeoNames の点）に結び、GeoJSONUpload.style で塗り分け、データセットとして
                                  分析・Atlas へ渡し、地図の状態の `ds` 欄（リンクそのものに表を入れる）・GeoJSON/CSV/GeoPackage・絵葉書で公開。
                                  リンクの文書の符号器と読み手（純関数）も持つ。Tools ▾・地図データの読み込みの隣・表を落としたとき・Atlas `data.studio`
table-bind.js                     **表の場所の列**（純関数）——各列が ISO 3166-1 の 2 文字・3 文字・数字コード／国名（Intl.DisplayNames が
                                  名前を持つ全ロケールと Natural Earth の名前の列から発見）／都市名（GeoNames）のどれかを値で判定し、行ごとに
                                  場所の鍵（ISO alpha-3、無ければ ADM0_A3／GeoNames id）を返す。同名は曖昧として解決しない（同じ行の国の列で絞る）
legal-text.js                     利用規約とプライバシーポリシーの**本文**（唯一の写し。JA/EN）
legal.js                          その本文をアプリ内モーダルに表示する（本文は開いたときに遅延モジュール legalText で読む）
ask-dialog.js                     アプリ内の確認・入力ダイアログ askInApp()（window.confirm/prompt の代わり。アカウント画面と地図エンジンの切替が使う）
dialog.js                         ダイアログの唯一の契約 window.IntMapDialog —— 登録簿（open/adopt・anyOpen）、Esc・Tab トラップ・
                                  閉じたときのフォーカス復帰、「押せる」の契約（role+tabindex を Enter/Space で押す委譲・makeActionable）、
                                  検索欄の listbox（矢印キー）。数える側は scripts/keyboard-reach.mjs
map-narrator.js                   地図のテキスト代替——視覚的に隠した role=status に、中心の場所（過去の年は
                                  その年の記録から）・表示中の日付・Active layers・表示範囲の件数・選択中の地物を
                                  落ち着いてから 1 文で。#map を名前つき region にし、Alt+N / Alt+Shift+N で中心付近の
                                  地物をレンダラ自身のクリック経路（GE().events.pressAt）で押す（map-a11y-structure）。
                                  Alt+R / Alt+Shift+R は js/map-reader.js を必要になったときだけ取りに行く（keyboard-and-offline）
narrator-api.js                   narrator が lazy な読み手（map-reader.js・offline-maps.js）へ渡す戸口（say・summarise・enrich・host・engine）。
                                  **import を持たない葉**——lazy が map-narrator.js を import すると narrator が lazy と共有され、
                                  共有モジュール同士の辺を entry へ折り込めず eager の request が 1 本増える（vite.config.js の codeSplitting の註）
map-reader.js                     **地図を言葉で読む**——Alt+R で中心にあるもの（場所と行政区分・国・標高・現地時刻・表示中レイヤーの値）を
                                  読み上げ、Alt+Shift+R で読み上げモード（地図を動かすたびに、動いた向きと距離のあとに同じ段落）。
                                  地点プロファイル（place-dossier.js の `placeProfile` / `profileSpeech`）を話すだけで、
                                  ライブ領域に書くのは narrator だけ。Settings ▸ キーボード のスイッチと Atlas の settings.mapReading が同じ関数を呼ぶ
office-writer.js                  **Excel (.xlsx) を依存なしで書く**——stored ZIP + SpreadsheetML。数は数・"01100" は文字・NaN は空で件数を返す・
                                  列/行/セル長/シート名は形式の上限で、超えたら黙って切らず名前付きで断る。`gis-export.js` の `xlsx` 形式が呼ぶ。
office-writer.js                  **唯一の Excel (.xlsx) 書き手（文書の表も、データセットの書き出しもここを通る）**——stored ZIP + SpreadsheetML。数は数・"01100" は文字・NaN は空で件数を返す・
offline-plan.js                   **持ち歩ける地図の純粋な部分**——タイル範囲・日付変更線・粗い順・収まる細かさ、
                                  そして「保存してよいか」の判定（`verdict`）。許可は `data/offline-sources.json` が述べたものだけで、
                                  述べられていないホストは `not-stated`＝拒否（沈黙は許可ではない）
active-shell.js                   現在ページを制御しているサービスワーカーに、起動用キャッシュの完全性を問い合わせる。
offline-maps.js                   **持ち歩ける地図（オフライン）**——表示範囲の地形タイルと、開いたレイヤーの IntMap 自身のデータ・コードを
                                  `intmap-page-offline-v1` に保存し、sw.js が回線なしのときだけ返す。保存前に大きさ（タイルの重さは実測）と、
                                  保存しないもの＋理由（規約）を見せる。保存済みの一覧と削除。Settings と Atlas の settings.offlineMaps が同じ関数を呼ぶ
legal-page.js                     同じ本文を privacy.html / terms.html として出す（chrome は9言語）
showcase.js                       見本の地図の宣言（純データ）と、scripts/showcase-capture.mjs が書くリンク・写真の生成領域。
                                  紹介ページ・アプリ内ギャラリー・Atlas の panel.showcase・spec・landing.mjs --check が読む。
                                  TOPICS はギャラリーの見出し（主題）
showcase-gallery.js               **アプリ内の作例ギャラリー**——検索欄の空の状態（何も打っていないとき）に作例とツアーの
                                  カードを並べ、「すべて見る」・data-im-gallery・Atlas の panel.gallery で一覧を開く。
                                  カードは showcase.js と tours.js から導く。1 タップで見本を開く openShowcase は
                                  Atlas の panel.showcase も使う（共有リンクの復元＋読み返し）。自動では開かない。必要になったときに読む
on-this-day.js                    **この日の歴史地図**——日付つき出来事の索引（time-index.js）の暦の日の切り口の読み手。暦の日の出来事・見出しの規則・
                                  文（en + jp）・地図のリンク（日付・場所・戦争のレイヤー・題）と、検索欄の空の状態のカード・
                                  日ごとのシート。Atlas の time.onThisDay、静的ページと下書き（Node）も同じ関数を読む。必要になったときに読む（§8.6.3）
weekly-earth.js                   **今週の地球**——data/weekly-earth.json の唯一の読み手。ISO 週の計算（builder も使う）・文（en + jp）・
                                  見出しの規則（最大の地震）・地図のリンク（場所・日・出来事を受け取ったピンとして）。Atlas の
                                  time.weeklyEarth と静的ページ・フィード・下書き（Node）が同じ関数を読む。必要になったときに読む（§8.6.4）
tours.js                          **授業ツアー**の宣言（純データ）——地図の状態を順に並べ、各段に日英の語り（say）と生徒への問い（ask）。
                                  段は見本（showcase.js）を名指すか、見本と同じ形の意図を持ち、そのリンクは
                                  scripts/showcase-capture.mjs が書く生成領域 CAPTURED_STEPS。`?tour=<id>&step=<n>` の読み書き
tour-player.js                    **授業モード**——ツアーを全画面で再生する（地図・凡例・出典表示・通知だけを残し、大きな文字の
                                  パネルで「次へ／前へ」、矢印・スペース・Page Up/Down・Esc）。段は共有リンクの復元
                                  （IntMapBookmark.restore）で開き、時計とレイヤーを読み返す。Atlas が今の地図を段として記録する
                                  一時ツアー。ガイド（`?tour=guide`。js/tours.js `guideTour` が `guide: true` の作例から導く）も同じ再生器で進む。
                                  src/main.js が `?tour=` と設定の #btn-tours で、Atlas の panel.tour・js/onboarding.js の入口が要求時に読む
tour-builder.js                   **ツアー作成**——いまの地図（MapState.hash()）を段として足し、題・話すこと・問いを書き、並べ替え・
                                  差し替え・削除・プレビュー。ツアーは `?tour=custom&t=…` のアドレスそのものに入れて共有（codec は tours.js、
                                  上限は実測の 8,192 バイト）。下書きは localStorage。ピッカー・プレイヤーの「編集」・Atlas の panel.tourBuilder が読む
tour-worksheet.js                 **印刷用ワークシート**——再生中のツアーの各段をプレイヤーの go() で開き、time-lapse.js の mapDrawn で描き終えを
                                  待ち、map-recorder.js の postcard で撮って、生徒用／教員用の A4 の紙（地図・日付・問い・解答欄・出典）を
                                  印刷プレビューに出す（window.print）。授業モードのプリンタのボタンと Atlas の panel.tourWorksheet が読む
quest-engine.js                   **学ぶクエストの出題エンジン**（純関数・Node でも読める）——種類のレジストリ（場所当て where：GeoNames の
                                  settlement を人口の順位の対数で 3 段／年代当て when：この日の歴史地図の出来事、1 月 1 日付けと年を印字する文は除く）、
                                  seed からの決定的な問題列、1 つの採点尺度、挑戦リンク `?quest=<kind>.<seed>.<n>` の読み書き、その日のセットと連続日数の計算（§8.6.4）
quest-panel.js                    **学ぶクエストのパネル**——出題・地図のタップ・答えの大円と距離・年代当ての間は年の表示を body の class 1 つで隠す・
                                  合計と挑戦リンク・自己ベスト（localStorage）。閉じると時計と視点を戻す。クイズのメニュー・レイヤー ▸ ツール・
                                  src/main.js（`?quest=`）・Atlas の learn.quest が import() で読む（遅延・グローバル無し）。メニューの先頭は**今日のクエスト**
quest-daily.js                    **今日のクエストの記録と連続日数**——その日のセット（seed `d<YYYY>-<MM>-<DD>`）の最初の結果を、このブラウザ（localStorage
                                  `intmap_quest_daily`）とログイン中はアカウント（`quest_daily_results`）に残し、両方を合わせて連続日数・最近 7 日を数える。
                                  パネル・アカウントのシート・Atlas の learn.daily が同じ集計を読む（遅延・グローバル無し）（§8.6.4）
csv-cell.js                       CSV の文字セル 1 規則 csvText——= + - @・タブ・改行で始まる文字に先頭のアポストロフィ（OWASP CSV injection）。クラスの集計と国の比較表が共有
quest-class.js                    **クラスのセット**（DOM なし）——クラスのリンク `&class=<code>` の読み書き、答えが運ばれる形（場所＝[lng,lat] 小数 3 桁・年・null）、名前が拒まれる文字 `NAME_REFUSED`（DB の display_name() と同じ集合）、
                                  エンジンで全提出を採点する集計（問題ごとの平均・中央値・いちばん苦戦した問題）、CSV、`class_sets`／`class_set_answers` と生徒の 2 つの RPC の扉（§8.6.4）
quest-class-board.js              **先生のボード**——クラスのセットの一覧・作成・1 セットの結果（リンク・受付の開閉・平均・苦戦した問題・場所の問題のクラスのタップを地図に・
                                  年の分布・生徒ごとの得点・提出の削除・CSV）。採点は quest-panel.js の questionsOf() のエンジン。Atlas の learn.class も読む（遅延・グローバル無し）（§8.6.4）
supporter.js                      IntMap を支援する——支援パネルの「支援の使い道」（プラン表の 1 日の上限と
                                  public.operating_stats() の今月の AI 要求数・トークン数）と、控えめな提案カード
                                  （Atlas の 1 日の上限に達したとき・7 日目に一度だけ。閉じたら眠る）。Stripe の 2 リンクの宣言。
                                  window に何も出さない（app-body.js が install し、atlas-cap-panel.js の `operatingCosts` が開く）
org-page.js                       組織向けページの唯一のスクリプト（素の script・window に何も出さない）——テーマ、言語の選択、
                                  相談フォームの送信（reader-reports へ kind inquiry。201 のときだけ「送った」）、支援のページの
                                  今月の AI 利用量（operating_stats）と支援者の一覧（supporters）の読み込み。文は持たない（ページの data-msg-*）
admin-corrections.js              admin-corrections.html の動き——管理者の確認、報告を地図の点と一覧で、読者の表示を開く、近くの報告（重複候補）、
                                  歴史の年の確認手順（hist-fidelity の列挙）、状態・回答・変更内容・公開の保存（素の script）
map-corrections.js                地図の誤り報告の読者側——カード（地点・表示・年を添付）、送信（reader-reports kind correction）、受付番号の保管、
                                  回答の読み取り（受付番号とアカウント）、回答の通知、公開記録。クリックで取得（起動経路に載らない）
atlas-cap-corrections.js          Atlas の corrections.* —— report（下書きしてカードを開く・送るのは読者）／mine／log
atlas-cap-work.js                 Atlas の能力 — 作業成果物（work.job・綴り `work`）。成果物の保存・取り出し・比較・書き出し・作業場の選択。既存の書き出し・チャート・添付・データセット登録を呼ぶ扉
atlas-cap-community.js            Atlas の community.* —— browse（目録）／open（地図で開く）／list（掲載・表示名は訊く）／unlist／mine（届いた数）
admin-auth.js                     運営コンソールの唯一のサインイン（window.IntMapAdminAuth・素の script）——パスワード→TOTP（初回は登録）で aal2、
                                  セッションはそのタブの sessionStorage（キー intmap-admin-auth）、破壊的操作前の stepUp。これを読むページが
                                  コンソールで、scripts/admin-site.mjs がアプリとは別の origin へ組み立てる
admin-inquiries.js                admin-inquiries.html の動き——管理者の確認、相談の一覧・状態・メモ・削除、支援者の掲載・非表示・削除
admin-delegation.js               運営コンソール admin.html の Delegation タブ（素の script・window.IntMapAdminDelegation）——RPC delegation_overview を日別の表・棒・コード上位で描く
admin-pipeline.js                 相談のコンソールの Pipeline タブ（ES module・admin-inquiries.js がタブを開いたとき import()）——会話の段
                                  （lead→talking→trial→adopted|declined）・次にやること・期日。語はページの data-*（inquiry-shape.js が正本）
web-browse.js                     **ウェブ操作の戸口**——Edge Function web-browse を読者のセッションで呼び、閲覧状態（現在の URL・ホスト単位の cookie・直前のページの ref 表）を保ち、答えにインジェクション境界の注意書きを付け、取得したファイルを GeoJSONUpload.handle（落としたファイルと同じ戸口）へ渡す。資格情報・POST・スクリプト実行は持たない。
weather.js                        気象（export wind / weatherEC / weatherPanel）
wx-models.js                      予報モデルのレジストリ window.IntMapWxModels——提供モデル・出典・ライセンス。格子／変数／気圧面／予報期間は live metadata から導出（書き写さない）
wx-source.js                      ガードされた唯一の気象／UV ソース window.IntMapWx
wx-ecmwf.js                       ECMWF IFS モデル本体 window.IntMapECMWF——予報時刻軸・.om URL・復号済みの場・配色表
wx-wind.js                        風の粒子レンダラ window.IntMapWindGL——WebGL 1描画呼び出し／実経過時間基準
waves.js                          波レイヤー window.IntMapWaves（遅延）——行と凡例、モデル切替（`roles:['wave']` の全モデル）、
                                  js/wx-ecmwf.js の読みと下のレンダラの結線。自分では描かず、取りに行かない
waves-gl.js                       波のレンダラ window.IntMapWavesGL——MapLibre の custom layer。ラスタ（4×4 Catmull-Rom・
                                  LUT の線形フェッチ・海岸線は 0.66 の二値化）と波向きの粒子。
                                  球の投影には描けない（docs/MAP-LAYERS.md §7.14）
waves-palette.js                  波高→色 window.IntMapWavePalette——12 ストップ・0〜12 m・1024 段の LUT と
                                  凡例用の CSS グラデーション。色の写しはここにしか無い
place-framing.js                  どこまで寄るか window.IntMapPlaceFraming
country-extent.js                 その国が「在る場所」の枠 window.IntMapCountryExtent——遠い海外領土を外し、±180 をまたぐ範囲を区間として書き下す
proxy-fetch.js                    ACAO を返さない上流を**自前の relay だけ**で取る唯一の梯子（第三者の公開プロキシは無い）。
                                  `ownRelayUrl()` はその URL を受け付ける自前 relay の URL（<img>・Cache API の呼び手用）。
                                  fetch-relay の許可表は supabase/functions/_shared/fetch-relay-policy.js を import する。
                                  `opts.as` が受理する文書の形（feed／html／json／text）、`opts.budgetMs` が ladder 全体の上限、
                                  `opts.direct` が相手先を先に試すか、`opts.signal` が停止。⚠ 締切は**本文の読み終わりまで**掛かる。
                                  `clockFor(url, via)` は 1 回の取得の秒数を host ごとに答える（直接／自前 relay 段）
service-status.js                 **「IntMap のいま」**（状態ページ）——この端末（オンライン・オフラインで開けるか・保存量）／
                                  描けないレイヤーと理由／毎晩の確認でデータ元が応答しているか（いつから・最後の応答）／Atlas の
                                  品質評価。`data/service-status.json` を読む。`upstreamRow` は失敗した要求の URL を
                                  その提供元の夜の記録と結ぶ（`layer-state.js` が使う）、`sourceNote` は出典の一覧に同じ文を出す。
                                  初めて使われたときに取得（握りは `layer-state.js` の `window.IntMapStatus`）。08-ui.md §8.1.3
                                  毎晩の確認の**記録**（`history`）も読む——晩ごとの応答率の棒・データ元ごとの帯・`sourceRecord`
                                  （「直近 N 晩の確認のうち M 晩で応答」）と、Atlas 評価のセッション不要の半分（`atlasEval.offline`）
whats-new.js                      **「新着」**——IntMap に加わった読者に見える変更（`whats-new.json`、build が dev-notes/ の
                                  `newsen`/`newsjp` から書く）。設定 ▸ 新着・未読の印（ボタンが初めて画面に入ったときに数える）・
                                  Atlas の `system.whatsNew` が読む。初めて使われたときに取得（握りは `layer-state.js` の
                                  `window.IntMapWhatsNew`）。15-ops-quality.md §15.9
readiness-check.js                導入前の接続診断の規則——描画文脈（maplibre-gl と同じ）・接続先を 3 層に分ける（index.html の preconnect／基盤／
                                  レイヤー）・1 回の no-cors 問い合わせ（到達／到達できず／時間内に応答なし）・WebSocket で使う接続先はその WebSocket を開いて確かめる・
                                  端末がオフラインなら何も訊かず `offline`・昨夜の確認と結ぶ判定。
                                  readiness.html（js/readiness-page.js）と Atlas の system.readiness が読み、scripts/org-pages.mjs が許可リストを書く。08-ui.md §8.6.6
readiness-page.js                 readiness.html の動き（素のまま配るモジュール）——押すと診断し、行ごとに結果を書き、結果をコピー・保存・相談へ添付
host-match.js                     出口の台帳（`scripts/outbound-hosts.json`）のホスト名・パターン（`*.wikipedia.org`）の照合 1 つ。
                                  `scripts/upstream-liveness.mjs` と `service-status.js` が同じ関数を読む
fetch-deadline.js                 締切つきの取得 `jsonWithin()` / `readWithin()`——相手が答えるのをやめても必ず終わる 1 回の取得。
                                  `opts.idle` は本文の塊ごとに時計を掛け直す（大きなファイルの無音を測る）。
                                  `opts.bytes` は本文を `text` でなく `bytes`（ArrayBuffer）で返す（gzip を壊さないため）。
                                  投げる例外は `reason`（timeout／aborted／network／http／parse）を持つ。
                                  import できない classic script 向けの `window.IntMapFetchWithin` は `js/app-body.js` が置く
                                  （このファイルは何も import しない——共通チャンクの循環を作らないため）
boot-stage.js                     **携帯がいつ読むか**の宣言 window.__imBootStage。起動時の段（boot／settled／need）を
                                  資源ごとに「誰が・いつ・なぜ」の行で持ち、読み手は自分の発意の読みの前に `at(行)` を待つ。
                                  settled＝起動画面が上がった後の idle、1 つの idle につき 1 件。携帯以外も settled 行は settled、残りは boot（stageFor）。
                                  `npm run check:perf` が起動グラフの `data/…` を全部発見して宣言との一致を測り、
                                  boot 行の合計を phone.bytes／phone.requests の天井にする
ne-countries.js                   Natural Earth admin-0（110m／50m／10m）の復号器 window.__imNECountries。
                                  data/ne-countries/ の可逆形式（属性はそのまま・座標は整数マイクロ度の差分）を上流と
                                  深く等しい FeatureCollection に戻す。10m は区切って復号する
data-door.js                      **同梱データ `data/` を読む唯一の扉** `loadData(url, {as, cache})`（ES import。classic script は window.IntMapDataDoor.load）。
                                  解決後の URL と形（json／text／arrayBuffer）ごとに Promise を 1 つだけ共有し、読めた値は
                                  WeakRef で持つ（誰かが持っている間は再取得しない・生の文書を常駐させない）。失敗は保持せず
                                  次の呼び出しで読み直す。時計は `fetch-deadline.js` の idle 時計＋`clockFor`。gzip は先頭の
                                  バイトで判定し、展開と parse は Blob Worker（無ければ同じ関数をページで）。例外の `reason` は
                                  timeout／network／http／parse／unsupported／worker
overpass.js                       **Overpass の唯一のクライアント** `overpassQuery()`——ミラー一覧を持つ唯一のファイル。
                                  予算は問い合わせ自身の `[timeout:N]`＋本文の余裕、応答の無いミラーは持ち分を過ぎたら
                                  次のミラーを並走させ、観測された失敗は即座に次へ。全滅は `OverpassUnavailable` を投げる
                                  （空の答えとは別）。`race`・`budgetMs`（下げるだけ）・`accept`・`historical`（OHM）・`relay`。
                                  window.IntMapOverpass ＋ ES import の両方（同一の関数）
atlas-longform.js                 Atlas の**長文を章ごとに書く部品**（`research.longform`）——アウトライン→章ごとに 1 リクエスト→書いた端から保存→最後に結合。モデルが途中で切った章は続きを書かせ、同じアウトラインで頼み直すと書いた章は再実行しない
atlas-delegate.js                 Atlas の**委譲の基盤**——仕事の契約・実行者・追記だけの事象記録（関係つき）・作業場・実費・子のモデルの実行役（許可された読み取り能力を呼び、能力表を語で引く）・委譲を端末に残して再開する保存口（`research.delegate` が使う。docs/architecture/05-ai.md「委譲」）
atlas-delegate-worker.js          Atlas のブラウザー側の子 worker。委譲を実際に開始したときに読み込み、入力・観測・再開を扱う。
atlas-model-call-key.js           **モデル呼び出しの鍵**（`modelCallKey`）——worker が走らせた能力は子の鍵で、Atlas 自身が走らせた能力は利用者のターンの鍵で記録する、という 1 つの規則。`research.brief` 系・`web.search`・`research.longform` が共有する
atlas-job-core.js                 **契約と計画の核**——仕事の契約（`normaliseContract`）・同じ仕事の鍵（`contractKey`）・循環の検出・worker への指示文と答えの形（`workerSystem`/`workerPrompt`/`shapeOf`）・一覧を永続ジョブに計画する `planJob` と、次に始められる仕事を選ぶ `readyTasks`。import も globals も持たない純モジュールで、`atlas-delegate.js`（ページ）と Edge Function `atlas-jobs`（サーバ。`supabase/functions/_shared/atlas-job-core.js` が**逐語の写し**、`node scripts/sync-atlas-job-core.mjs`）が同じものを使う。docs/architecture/05-ai.md「永続ジョブ」
atlas-server-class.js             **永続ジョブが能力をどこで動かせるか**——能力の記録から導く 3 つの区分（`read`＝サーバの twin を持てる／`parkable`＝地図やセッションを変えるのでジョブが保存し、ページが戻ったときに適用／`page-only`）。`js/cap-bridge.js` の `effectClass` の上に立ち、手で並べた一覧を持たない。Edge Function 側の写しは `scripts/sync-atlas-cap-classes.mjs` が生成する（検査は tests/exec-platform-checks.test.mjs）
atlas-job-products.js            **終わった永続ジョブが残すもの**——ジョブ 1 件につき作業 1 件（`wk-job-<uuid>`）を作業ストアへ。分担ごとに `answer`・統合結果を `document` として、内容が変わらなければ足さず、変われば次の版にする。作業記憶へ「ジョブが未了」（kind `job`＝ターンをまたいで残る）と終了を伝える。検査は tests/exec-platform-checks.test.mjs
atlas-jobs-client.js              永続ジョブのページ側——`makeJobsClient`（start/list/get/cancel/amend・RLS 越しに自分の行だけ）・`jobFacts`/`jobText`・進捗カード `renderJobCard`（終わった piece から順に出す・Stop と指示欄は実行中だけ）・カードを生かす `mountJobCards`
atlas-model-prefetch.js           `model.run` の**取得の登録**（`atlas-prefetch.js` へ）——能力モジュールは最上位の文を持てないので別ファイル
atlas-prefetch.js                 能力の**読み取りの先行開始**——外部から取って地図へ書く能力（`model.run`）の「取得」を、返信を解釈した時点で始める（書き込みの順は変えない）
atlas-orchestrate.js              Atlas の**オーケストレーション部品**（委譲の基盤の上に載る）——複数の結果を 1 つに読む `integrate`（重複排除・複数の子が扱った地点・戻らなかった子の状態）・`fanOut`・`verifyContract`・読み取り専用の能力を直接走らせる実行役・種別で振り分ける実行役（`research.delegate` が使う。docs/architecture/05-ai.md「委譲」）
atlas-fact-comparability.js       Atlas — 複数の子の事実を「並べてよいか」で観測する（単位・範囲・境界・期間・集計の同異、Semantic Layer の comparable()、対象の紐が期間内に変わったか）。判定はせず status も変えない。DOM なし
atlas-fact-merge.js              Atlas — 複数の子が構造化事実（`facts`: 対象・属性・値・単位・時点・出典・Evidence id）で述べたことを、**実世界オブジェクト**と属性で突き合わせ、一致／矛盾／単独／欠落に分ける `mergeFacts`。名前→対象の解決は注入された `resolve`（セッションの世界オブジェクト索引と永続グラフ）で、名前一覧は持たない。
atlas-deadlines.js                Atlas の証拠集めが使ってよい時間——予算3つ・締切つきの gather・停止の届く JSON 取得器
perf-hud.js                       実機の計器 `?perf=1`
admin-literal.js                  admin.html の初期データ読み取り——**評価器ではなくパーサ**
safe-html.js                      **出力の無害化の唯一の正本** `window.IntMapSafe`＝{html, esc, url, text, flag,
                                  markup（落ちる場所で escape するタグ）, trusted, isMarkup}。アプリ
                                  （src/main.js）・sources.html・admin.html・ES module（import）・Node の検査が同じ
                                  ファイルを読む。他の場所の独自エスケープは scripts/safe-output.mjs の台帳が数える
safe-html-module.js               ES module 用の入口。同じ IntMapSafe オブジェクトを export する
icons.js                          **アイコンの唯一の置き場** `window.IntMapIcons`＋ES export。24 グリッド・線幅 1.75・丸い端・
                                  currentColor の線画を名前で持つ（ICON_NAMES）。icon()＝markup（IntMapSafe.markup 製）、
                                  iconNode()＝<svg> 要素、withIcons()＝訳文の `{icon:名前}` を描く、iconImageData()＝地図の
                                  シンボル用の画素、hydrateIcons()＝静的マークアップの `data-icon` 枠。未知の名前は throw。
                                  見た目の規則は css/intmap.css の `.im-icon` 1 つ。静的ページ用に vite の STATIC_ASSETS でも配る
inline-actions.js                 **マークアップがコードを動かす唯一の方法**——`data-im-click="名前"`（change／error も）と
                                  `data-im-arg`。window の capture で 1 つのリスナが ACTIONS（語彙の唯一の宣言）を引き、
                                  未知の名前は拒んで記録する。CSP に 'unsafe-inline' が無いので onclick= 等は動かない
                                  （scripts/csp.mjs が両方向に照合。src/main.js が描画より前に import）
```

### 3.11 `data/`

```
curriculum-units.json             単元対応表の正本——学習指導要領（平成30年告示）地理歴史・イングランド KS3・C3 次元2 の単元を
                                  一次資料から文字どおり引用し、典拠（URL・閲覧日・sha256・ライセンス）と、単元ごとに開ける見本・
                                  状態（視点＋データレイヤー）・ツアー・クエストを持つ。手で書く。読むのは scripts/curriculum-kit.mjs
admin1-world.json.gz              世界の第1級行政区画（Natural Earth 10m 由来・247か国 4,515区分・2.38 MB）。
                                  気象警報レイヤーが「発令なし」を区分単位で塗るための索引で、警報の
                                  形を引く最後の段でもある。生成は scripts/build-admin1.mjs
ne-countries/                     Natural Earth admin-0 の 3 縮尺（110m 187 kB・50m 705 kB・10m 2.81 MB、gzip）。
                                  natural-earth-vector の固定コミットから scripts/build-ne-countries.mjs が作る可逆形式
                                  （上流の CDN から @master で 4.34 MB を読んでいたものの置き換え）。パブリックドメイン
gazetteer-world.json.gz           世界の地名の長い尾（cities1000 由来・18言語）。必要になった時に取得する
                                  （ニュースの地名解決が見出しを処理したとき・地名検索欄に手を伸ばしたとき・
                                  読み手が warm() を待つとき。起動の索引作りは取りに行かず、届くのを待つだけ）
histcities-homonyms.json.gz       歴史都市名の記録が使う綴りに一致する**世界中の全集落**（cities500 由来・
                                  重複排除なし）。ブラウザには配信されない——`check:histcities` が
                                  「その綴りはこの1都市を指すか」を訊く相手。生成は
                                  scripts/build-histcities-homonyms.mjs
service-status.json               **昨夜の確認を読者へ**——上流ホストごとの判定・`what`/`whatJp`・最後に応答した時刻・
                                  応答しなくなった時刻（`upstream-liveness` の結果から）と、Atlas の夜間評価の実行記録。
                                  先頭に出自（IntMap 自身の測定）を値で持つ。生成は scripts/build-service-status.mjs
                                  （`.github/workflows/tle-refresh.yml` が 1 日 2 回）。`history` に毎晩の判定を 1 晩 1 文字で最大 90 晩
                                  （公開台帳）、`atlasEval.offline` にセッション不要の評価の件数
connection-ledger.json            **このページの通信を何と突き合わせるか**——`scripts/outbound-hosts.json` の全行のうち読者に見せる部分
                                  （host・形〈disclosure／link／dormant／removedBy〉・what・送るもの・Privacy §4 の語句・要求する行の probe〈毎晩の確認と同じ
                                  1 回の要求。導入前の接続診断が読む〉）。生成は
                                  scripts/connection-ledger.mjs（`--write` / `--check`）。`check:datagov`（規則 outbound-disclosed）が突き合わせる
device-storage-ledger.json        **この端末に保存されているものを何と突き合わせるか**——ブラウザのコードが書き込む全ての名前（キー・
                                  データベース・キャッシュ。`*` は実行時に決まる部分）と、その種類・読者向けの語（en/jp）・書くファイル、
                                  Cookie を書く箇所の数。生成は scripts/device-storage-ledger.mjs（`--write` / `--check`）。
                                  `check:datagov`（規則 stored-disclosed）が突き合わせる
offline-sources.json              **どの供給元のファイルを回線なしで使えるよう保存してよいか**——`scripts/outbound-hosts.json` の各ホスト行の
                                  `offline`（allowed・kind・pathPrefix・規約の URL・理由）から導出。述べられていないホストは入らない。
                                  生成は scripts/offline-sources.mjs（`--write` / `--check`）。`check:datagov`（規則 offline-declared）が突き合わせる
hist-places.json                  Pleiades の独立地名（10287 地点・18276 件の年代付き名称記録）。CC BY 3.0。
                                  出典の代表点・原綴り・転写・言語コード・期間を保持し、Chronos 旅行時に遅延取得。
                                  名称の期間は創建・廃絶の年代を意味しない。生成は scripts/build-hist-places.mjs
hist-urban.json                   歴史上の都市人口（Reba・Reitsma・Seto 2016＝Chandler と Modelski の表に座標を付けたもの。CC BY 4.0）。
                                  各数値を出典の表・記載年・位置の確からしさ（1〜3）とともに保持し、補間しない。表示窓（記録自身の
                                  再記載の間隔から導出）・表をまたぐ同一性・hist-places / hist-cities への結び付きを含む。
                                  生成は scripts/build-hist-urban.mjs
sanctions.json                    経済制裁の指定対象（米 OFAC SDN・英国制裁リスト・EU 金融制裁リスト）を「主体×国」に集計したもの。国は所在地→国籍→
                                  船籍の順に結び付け、種類・根拠・措置・制裁体制・国連指定の実施数・指定日の範囲を持つ。国を特定できない対象は
                                  リストの文言のまま unplaced に数える。生成は scripts/build-sanctions.mjs
unga-votes/                       国連総会の記録投票（Voeten・Strezhnev・Bailey、CC0。第1〜77会期・1946〜2023年）。index.json が加盟国・会期・
                                  全採決の記号・日付・主題・説明、s<NN>.json が会期ごとの投票（加盟国 1 人 1 文字）。生成は scripts/build-unga-votes.mjs
border-crossings.json             OpenStreetMap の国境検問所（barrier=border_control）。記載のあるタグだけ（開所時間・通過できる人・通過手段・
                                  検問の種類など）と、その地点の IANA 時間帯（timezone-boundary-builder・ODbL）。生成は scripts/build-border-crossings.mjs
hist-cities.json                  時計の年の都市名の記録（6474 都市・9241 の歴史名・125 か国）。
                                  手書き＋Wikidata（CC0）＋OpenHistoricalMap（CC0）＋Pleiades
                                  （CC BY 3.0）の和集合で、行ごとに
                                  **出典**と**日付精度**（日／月／年／世紀／不明）を持つ。時計が「今」を
                                  離れた最初の 1 回だけ取得する。
                                  ⚠ **言語の欄は「誰かが書いたもの」だけを持つ**（#R717）。span ごとの
                                  `a` は 9 言語に対する**実証のビット列**で、ビットが立っていない言語には
                                  欄そのものが無く、`js/hist-cities.js` が `en` へ退く。以前は 9 欄すべてを
                                  英語綴りの写しで埋めており、ビットが「誰も書いていない」と言っている隣で
                                  ファイルが 67,622 件の訳語を主張していた（3.05 MB → 1.62 MB・gzip 681→414 kB）。
                                  ⚠ その `en` は**記録自身の綴り**で、**537 span はラテン文字ではない**
                                  （1800 年の北京は 順天府）——件数はファイル自身の `note` が述べ、
                                  `check:histcities` がラチェットで抑える
gazetteer-phone.json.gz           携帯が取りに行くのはこちら。上のファイルの先頭 12,000 行を切り出したもの
ecoregions_2017.geojson           エコリージョン（自前ホスト）。**配布されるのはこれだけ**
  └ 同内容の JS グローバル版      `ecoregions_2017.js`（#R13b の `file://` 対策・`window.__ECOREGIONS_2017`）。
                                  中身は上と**バイト同一**なので `vite.config.js` の `STATIC_EXCLUDE` で
                                  dist から外してある。リポジトリからは消していない
railways/                         世界の鉄道（#R388 OpenStreetMap の実タグ）
  ├ world.json.gz                 z<6.5 の全世界（幹線・支線を一般化。文字列は持たない）
  ├ c/<lat>_<lon>.json.gz         5°セル。z≥6.5 で表示範囲ぶんだけ取得（路線名・事業者・OSM way id つき）
  ├ st/<lat>_<lon>.json.gz        駅・停留所。5°セル（z≥8・135,238件）
  └ index.json / st-index.json    存在するセルの一覧と gz バイト数（線／駅・404 を撃たないため）
whc-sites.json                    世界遺産（UNESCO 世界遺産センター）。登録物件と、その名称を
                                  ユネスコが公表している全言語ぶん。**点は `points` の平坦な
                                  数値配列**（[物件index, lng, lat, 国index]）で、構成資産
                                  1 地点につき 1 組。区分・地域・国の語彙もこのファイルが持つ
whc-detail.<locale>.json.gz       同・解説文（言語ごとに 1 本）。ユネスコが訳を出していない物件は
                                  その言語のファイルにも英文が入っているので、パネルは 1 回しか
                                  取得しない。`scripts/build-whs.mjs` が両方を生成する
volcanoes_gvp.json                火山（Smithsonian GVP 完新世＋観測機関が語っている座）
crust1.bin.gz / .json             CRUST1.0（地殻構造）
slab2.bin.gz / .json              Slab2（沈み込み帯のスラブ面）
tectonics.bin.gz / .json          PB2002（プレート境界）
vs30.png / vs30-phone.png / .json 場址項 Vs30 のラスタ
bathymetry.png / .json            海底地形
land-mask.png / .json             陸／海マスク
subcables.json                    海底ケーブルの経路（`scripts/build-subcables.mjs` が生成）。
                                  1本の Feature ＝ 1区間で、`quality` が verified / reconstructed /
                                  estimated、`src` がその出典。⚠ これが表示の主系統で、
                                  TeleGeography からの取得は移行用の fallback として残っている
subcables-lp.json                 陸揚げ地点（点）。既存の黄色い点はこれを描く
subcables-meta.json               ケーブル単位のメタデータ（所有者・RFS・総延長・接続国・
                                  陸揚げ地点）と、陸揚げ地点ごとの「ここに来るケーブル」。
                                  クリック時のポップアップと「世界とのつながり」のデータ（国ごとの共有系統）が読む（線の描画は読まない）。
                                  ⚠ カードを9言語で出すための**結合鍵**も持つ——国名の
                                  ISO 3166-1 alpha-2（`countryCodes` / `cc`）・`rfsMonth` /
                                  `rfsQuarter`・`lengthKm`。国名や月名の訳語は入れない（CLDR）
subcables.build.json              生成の記録——件数・km・出典別の採否とライセンス・QA の全数値
subcable-overrides.json           生成の**訂正をデータとして持つ**もの（別名表・採否の明示・
                                  1セルより狭い水路・ケーブルが敷かれている川・追加の経由点・
                                  CLDR と綴りが違う国名の ISO コード）。コードに緯度経度を書かない
precip-mm.png / .json             年降水量の値格納ラスタ（8bit の log(mm)）と、その格子・帯・色
precip-year.png / .json           年別の年降水量（1枚に縦積み）
country-facts.json                国詳細カードの6欄——首都・通貨・言語・隣接（陸の国境）・時間帯・
                                  国連加盟（＋ demonym / independent）。**restcountries.com が撤去された
                                  ので同梱に切り替えた**（#R453）。上流は mledoze/countries（ODbL・
                                  restcountries 自身の上流）と IANA time-zone database。鍵は
                                  `js/countries-ui.js` が導くコード。生成は
                                  `scripts/build-country-facts.mjs`（`npm run build:countryfacts`・
                                  `--check` で上流と byte 比較）。カードを開いたときだけ取りに行く
airports.json                     国ごとの**定期便のある空港の規模**（大規模＋0.25×中規模）。
                                  パンデミック・シミュレーターの国際伝播が、行き先の「到達魅力」に
                                  使う（`js/playground.js` がシムを開いたときだけ取りに行く）。
                                  上流は OurAirports（public domain）＋ mledoze/countries（ISO2→ISO3
                                  のみ）。生成は `scripts/build-airports.mjs`（`--check` で上流と比較）。
                                  ⚠ **路線でも便数でも旅客数でもない**——航空インフラの規模である
mobility.json                     **国どうしの航空路線数**（有向 4,565 ペア・出発国 230）と、国別の
                                  **実測の入国旅行者数**（World Bank `ST.INT.ARVL`・2019 年以前の最新年）。
                                  パンデミック・シミュレーターが「次にどの国へ届くか」を引く重みに使う
                                  （`js/playground.js` がシムを開いたときだけ取りに行く）。路線数は「世界とのつながり」の航空路も読む（§7.3j）。
                                  上流は OpenFlights（ODbL 1.0）＋ OurAirports（public domain・空港コード→国）
                                  ＋ World Bank（CC BY 4.0）。生成は `scripts/build-mobility.mjs`（`--check` あり）。
                                  ⚠⚠ **路線表は 2014 年 6 月で更新が止まっている**（OpenFlights 自身が明記）。
                                  それでも使うのは、**公開されていて現行の二国間旅客行列が存在しない**から
                                  （OAG・ICAO TFS・Sabre は商用）。**座席数でも便数でも旅客数でもない**
                                  ⚠ **0 は「誰も行き来しない」ではない**（乗り継ぎは路線表に写らない）ので、
                                  モデルは置換ではなく距離カーネルと**混合**する（`ROUTE_MIX`）
                                  ⚠ 出国者数・搭乗者数の列は**実測したうえで配っていない**——理由は
                                  スクリプトのヘッダと `DEV-NOTES.md` #R678
health.json                       国別の**エピデミック対応力**——WHO UHC サービス被覆指数（SDG 3.8.1・195）／
                                  WHO IHR SPAR 能力7「健康危機管理」（194）／WHO/UNICEF の DTP3・MCV1 接種率（236）。
                                  パンデミック・シミュレーターの `health` / `response` / `delivery` と、
                                  麻疹の「現在の世界」の**国別初期免疫**に使う。上流は WHO GHO
                                  （CC BY-NC-SA 3.0 IGO）＋ World Bank（CC BY 4.0）。生成は
                                  `scripts/build-health.mjs`（`--check` あり）。
                                  ⚠ **MCV1 は小児の接種率**を全人口の免疫として読んでいる（モデルは年齢構造を持たない）
                                  ⚠ **COVID-19 の国別免疫の列は無い**——ハイブリッド免疫は接種率ではなく、
                                  国別に公表している機関が無いので、作れば観測ではなく発明になる
hdi-series.json                   HDI（UNDP）193か国 × 1990–2022
maddison.json                     マディソン・プロジェクトの歴史 GDP・人口（1850–2018・`scripts/build-maddison.mjs`）
data/cshapes-continuity.json      CShapesの両側の政体が共有する区間、連続期間と縮尺の限界、発効日付きの局所国境線。scripts/build-border-continuity.mjs が生成する。
data/cshapes.js                   歴史的国境（CShapes 2.0・1886-01-01〜2019・**CC BY-NC-SA 4.0**）。
                                  ⚠ 束の `src` が**自分のライセンスを名乗る**（#R717）——歴史の 6 束のうち
                                  ここだけが名乗っておらず、**表示が再配布の条件になっている唯一の束**だった。
                                  史実で審査した所見（条約の施行日への変化日の移動・島の帰属・輪郭の一部（地域）の
                                  持ち主と期間・CShapes に無い単位）は `scripts/cshapes/review.json` が述べ、
                                  `scripts/build-cshapes.mjs --review` が束に当てる（冪等。読者への註は束の
                                  `review.notes`＝カードの説明行）。地域を切る線（`regions`）は CShapes 自身の行・
                                  OpenHistoricalMap の版を固定した関係・条約が座標で述べる線から導き、`--regions` が
                                  `scripts/cshapes/regions.json` に撮る（切り方は `scripts/cshapes/cuts.mjs`）。調印日で記録された変化の
                                  候補は `--effective` が Wikidata に訊いて `scripts/cshapes/effective.json` に撮り
                                  （`scripts/cshapes/effective.mjs`）、`--check` が全候補の判定を求める
data/hist-borders.js              歴史的国境の 1689–1885（OpenHistoricalMap・CC0 1.0／`scripts/build-hist-borders.mjs`）。
                                  ⚠ **窓の下限は導出**——束の `window[0]` が正本
data/hist-eras.js                 全時代の国境スナップショット 54 枚（紀元前 123000 年〜西暦 2010 年・
                                  aourednik/historical-basemaps・**GPL-3.0**・`window.__HISTERAS`・
                                  `scripts/build-hist-eras.mjs`／`npm run check:histeras`）。
                                  1886 年より前の合成では最後に答える記録（下の `data/hist-eras-rest.js`）。
                                  ⚠ **git の外**（`data-assets.json`・`npm run data:pull` がコピーを置く）
                                  ⚠ **名前は英語 1 つだけ**——訳語は下の `data/histnames.json`
data/hist-clio.js                 **国境の合成の年単位の層**（Cliopatria v0.2.1・Seshat Global History Databank・
                                  **CC BY 4.0**・`window.__HISTCLIO`・`scripts/build-hist-clio.mjs`／`npm run check:histclio`）。
                                  紀元前 3400〜2019 年。1689〜1885 年は OpenHistoricalMap、1886 年からは CShapes と
                                  `data/hist-borders-late.js` が述べる土地をその日付ごとに除いた残り。
                                  行は hist-borders と同じ形（終わりは排他）＋ `f[9]`＝`{w, of, r, wn…}`
                                  （Wikipedia・属する領域・領域の印・史実が外した名前）。QID は検証済みのものだけ
data/hist-borders-late.js         **1886〜1923 年、CShapes が述べない土地の OpenHistoricalMap**（**CC0 1.0**・
                                  `window.__HISTBLATE`・`scripts/build-hist-clio.mjs --ohm-late`／`npm run check:histclio`）。
                                  OHM の `admin_level=2` 関係（`scripts/build-hist-borders.mjs` `buildLate` が読む）から、
                                  CShapes の土地をその変化日ごとに除いた残り。行は hist-borders と同じ形（終わりは排他）
data/border-provenance-ohm.json   束が落とした OHM の事実（リレーション id・`start_date`/`end_date` の原文・どの日付を誰が決めたか・
                                  `source*`/`fixme*`/`note*`/`*_event*` のタグ原文）を hist-borders と hist-borders-late の行ごとに（**CC0 1.0**・
                                  `scripts/build-border-provenance.mjs`）。各行が束の行の指紋を持ち、合わない行は使わない
data/border-provenance-clio.json  hist-clio の各行の Cliopatria 上流行（FromYear/ToYear・Seshat ID・Wikidata・MemberOf）と、描く端が
                                  Cliopatria の年か切った位置か（**CC BY 4.0**・同じビルダー）
data/border-provenance-gaps.json  HIST_ADMIN_GAPS の各記録の列 10〜12（出版元の鍵・単位・国）と記録自身の `sources`・`src`——ページへの
                                  継ぎ足しで落ちる列。復元の単位から調書へ辿るのはこれ（同じビルダー）
data/hist-eras-rest.js            年別の枚から、その枚を表示する日ごとに CShapes・OHM・Cliopatria が述べる土地を除いた残り
                                  （**GPL-3.0**・`window.__HISTERASREST`・すべての枚・日付を持つ片は `on`・南緯 60° 以南なし・同じビルダー）
data/hist-coast-snap.js           **記録の海岸が残した陸**——ある瞬間にどの行も描かない陸のうち、海に接し、1 つの政体の行だけに
                                  接し、その記録の帯（`inlandKmFor`）の内にある片を、その行の行として持つ（`window.__HISTCOASTSNAP`・
                                  同じビルダーの `--coast-snap`・`scripts/histclio/coast-snap.mjs`／`npm run check:histclio`）。
                                  海岸は記録の条件で決まる: OHM・Cliopatria の行は OpenStreetMap の陸地ポリゴン（**ODbL 1.0**・
                                  `@geo-maps/earth-lands-10m` 0.6.0・devDependency・ビルド時だけ読む）、継承条項のある記録
                                  （CShapes・historical-basemaps）の行は Natural Earth 1:10m admin-0（**public domain**・間引かない）。陸側の辺は親の行の線。
                                  行は親（`t`/`i`/`y`）と親が述べること（名前・識別子・日付 `d`・Cliopatria の meta `m`・枚の属性 `a`）を持つ
data/histnames.json               **歴史的な政体名の、記録をまたぐ 1 つの表**（Wikidata・**CC0 1.0**
                                  ＋ 上流の説明文の訳・`scripts/build-histnames.mjs`／
                                  `npm run check:histnames`）。`byQid` が `data/hist-borders.js`・`data/hist-borders-late.js`・`data/hist-clio.js` の
                                  述べる QID に、`byName.cshapes` / `byName.eras` が綴りに答え、
                                  `prose` が上流の**説明文**を訳す（`d` の印つき）。
                                  ⚠ **上流が書いた名前は上書きしない**。⚠ **出荷する言語の方針は
                                  `scripts/histnames/langs.mjs` の 1 か所**（いまは en / jp）
data/border-coast.js              歴史的な輪郭の各辺が「境界」か「その記録が持つ海岸線の写し」かの印（`data/` から
                                  **発見された**束すべて・いまは29・全 147,336 リング分／
                                  `scripts/build-border-coast.mjs`）。`imtb-line` / `imta-line` /
                                  `imta2-line` はこの印の run だけを描く。読み手は js/border-coast.js
                                  （束の索引でも**環そのものの同一性**でも引ける）。⚠ 面積 0 のリングは
                                  内部を持たないので描かない
data/hist-courses.js              **粗い記録の国境線を、史実が述べる川・城壁の実形で引き直す差し替え**（川・城壁の形は
                                  OpenStreetMap・**ODbL 1.0**・`window.__IMBCOURSE`・`scripts/build-hist-courses.mjs`／
                                  `npm run check:bordercoast`）。考証した事実は `scripts/histcourse/courses.json`（区間・期間・
                                  両側の政体の QID・出典 2 本以上）。中身は区間の線（OSM の頂点そのまま）と、Cliopatria の
                                  リングごとの差し替え範囲 `[a, b, 区間, i0, i1]`。読み手は js/border-coast.js（線だけ。
                                  塗り・名前・日付は触らない）。無ければ従来どおり描く
data/border-detail/               拡大表示用の境界線。OHM の 3 層は OHM 原典と同梱形状を照合したもの、
                                  出版元の調査記録（hist-admin-surveys・-nc）は出版元自身の座標を単純化せずに
                                  運んだもの。索引と空間別の断片を js/border-coast.js が表示範囲に応じて読み、
                                  元の境界線と置き換える。調査記録の索引は index-<記録>.json に分け、index.json は
                                  それを指すだけ。⚠ CC BY-NC-SA の記録（-nc）は断片も索引も別ファイルで、各断片が
                                  自分のライセンスを述べる（開いた形状と 1 つの断片に混ざらない）。
                                  ⚠ **git の外**（`data-assets.json`）。`npm run data:pull` が共有ストアへの
                                  リンクを置く。再生成の前に `node scripts/data-assets.mjs materialize border-detail`
data/hist-admin1.js               歴史的な第1級行政区分（OpenHistoricalMap・CC0 1.0・`window.__HISTADM1`・
                                  4,836件／rings 8,269・41.46 MB）。上と**同じリングプール形式の
                                  JS リテラル**で、既知の日付は日単位・開始日を含み終了日を含まない。
                                  生成は scripts/build-hist-admin1.mjs。
                                  ⚠ **各行の列 10 は OHM の relation id**——クリックしたとき、その 1 件だけを
                                  上流から原寸で取り直すために要る（名前ではなく id で訊く）
                                  ⚠ 被覆は部分的で、地図はそれを埋めずに言う（docs/MAP-LAYERS.md §7.7）
                                  門は `npm run check:histadmin`（残余は docs/TESTING.md）
data/hist-admin-pei-counties.js   セント・ジョン島の1775年の3郡。ホランドの原図にある所属と州のロット図を結合（`window.__HISTPEICOUNTIES`）
data/hist-admin-hawaii-tax-districts.js  1847年ハワイ王国の徴税区。王国法と州の旧地籍図を照合（`window.__HISTHAWAIITAXDISTRICTS`）
data/hist-admin-newberry-counties.js   Newberryの原本から欠測を補う第2級行政区分。アラスカ州レイクアンドペニンシュラ自治郡の1990年・2000年の原形（`window.__HISTNEWBERRYCOUNTIES`）
data/hist-admin2.js               歴史的な第2級行政区分（OpenHistoricalMap・CC0 1.0・`window.__HISTADM2`・
                                  22,691件／rings 23,416・45.91 MB・列 10 は同じく relation id）。同じ生成器の
                                  `--levels 5,6`。**z6 未満では取得もしない**——描かない縮尺で 10 MB 以上を
                                  払わせないため（docs/MAP-LAYERS.md §7.7）。門は第1級と同じ
                                  `npm run check:histadmin`——1 つの build が両方を焼くので、門も 1 つ
data/hist-admin3.js               歴史的な第3階層（OpenHistoricalMap の admin_level **7**・CC0 1.0・
                                  `window.__HISTADM3`・2,067件／rings 2,184・1.17 MB）。同じ生成器の
                                  `--levels 7`。**z8 未満では取得もしない**——第2階層の z6 と同じ規則で、
                                  「中央値の単位が 50 px 以上になる最初のズーム」から描く（#R564 の尺度）。
                                  ⚠ **level 8 は入れていない**（上流 23,922 関係＝2階層 82 MB がほぼ倍になる）。
                                  門は `npm run check:histadmin`（階層は data/ から発見される）
data/hist-kuni.js                 **IntMap 自身が導出した**日本の令制国 16 国（`window.__HISTKUNI`・1.82 MB・
                                  閉じた輪郭 6,561 本・85,305 頂点）。上と同じリングプール形式で、束（__HISTADM1）に
                                  **追記**される——第2の索引もラベル層もクリック経路も作らない。
                                  ⚠ **relation id を持たない**（列 10 が null）＝タイルが運びようがないので、
                                  線は `imta-gap-line` が描く。範囲は Asukana/Ryoseikoku_20230626_TSV（CC0 1.0）の
                                  z10 ラスタ、名前は Wikidata（CC0）。生成は scripts/build-hist-kuni.mjs
                                  （docs/MAP-LAYERS.md §7.7 に、なぜ同梱できる既製データセットが無いか）
data/hist-admin-changes.json      測量時点の市町村境と移管日から復元した行政区変更。scripts/build-hist-admin-changes.mjs から再生成する。
data/hist-admin-fill.js           **IntMap 自身が遡らせた**現代の第1級区分（`window.__HISTADMFILL`）。
                                  形は同梱の Natural Earth 10m（public domain・data/admin1-world.json.gz を
                                  読む。2 本目の写しを作らない）、**有効期間は Wikidata が述べる発足日**
                                  （P571・ISO 3166-2 コード P300 で結ぶ＝綴りではなく識別子）。
                                  ⚠ 5 つの条件を全部満たす区間だけを出す: ①上流が日付を**述べている**
                                  ②**その国自身の発足日より前には描かない**（区分は国より前には無い）
                                  ③その国の区分が**1つ残らず描ける日付**にだけその国を描く（出力側で交差）
                                  ④その年にその土地が**1つの政体の中にあった**（読者が見る国境の合成——CShapes・
                                  OHM の国境・Cliopatria・年ごとの枚の残り——に照合。CShapes の窓の後は今日の地図）
                                  ⑤OHM の記録と出版元の記録（data/hist-admin-surveys*.js）が既に答えている区間は**黙る**。
                                  どの政体も覆わない土地の単位は国の完全性を止めず、`unplaced` 欄に載る。
                                  hist-kuni と同じく束（__HISTADM1）に**追記**され、列 10 は null なので
                                  線は `imta-gap-line` が描く。門は `npm run check:histfill`
data/hist-admin-surveys.js        **出版元が測って日付を述べた**第1級区分のうち OHM に無いもの（`window.__HISTADMSURVEY`）。
                                  NRCan（カナダ 1867–2003）・Virtual Shanghai（中華民国の省 1912–49）・RISTAT（ロシア帝国の県 1897）・TRF-GIS（フランスの県 1870–1940）・
                                  Nejjar（1896 のオスマン／1926 のフランス委任統治）・Pelagios MAGIS（ローマの属州 117 と 303–324 頃）。
                                  行ごとに出版元の日付と精度（`dates`。導出した端は根拠つき）を持つ。derived ではない記録。
                                  生成は scripts/build-hist-admin-surveys.mjs、門は `npm run check:histsurveys`（docs/MAP-LAYERS.md §7.7）
data/hist-admin-surveys-qing-1898.js  1898 年の清・江西省。原図を位置合わせした省境。
data/hist-admin-surveys-bourbon-spain.js  1787 年のスペインの県・フエロ領。国立地理院原図の管轄輪郭。
data/hist-admin-surveys-saint-domingue.js 1777 年のフランス領サン＝ドマングの3軍管区。現代の海岸線を含む ODbL 1.0 の独立バンドル。
data/hist-admin-surveys-apostle-islands.js ウィスコンシン州昇格法による16島の州級所属と現代湖岸の輪郭。
data/hist-admin-surveys-nc.js     同じ形で、**CC BY-NC-SA 4.0** の条件を負う出版元だけ（`window.__HISTADMSURVEYNC`・
                                  HGIS de las Indias＝スペイン領アメリカの provincia mayor 1701–1808・Müller-Crepon＝サハラ以南の
                                  植民地の州・セルクル・郡 1895–1962。後者は CC0 だが外枠の一部が CShapes 由来）。data/cshapes.js と同じく
                                  開いた記録から分け、ファイル自身が `licence` を述べる
data/hist-admin-recon.js          **IntMap 自身が史実から復元した**第1級区分（`window.__HISTADMRECON`）。区分＝部品の和集合、
                                  所属＝出典つきの事実（調書 scripts/histrecon/dossiers/*.json と明治の府県 scripts/histrecon/meiji-*.json）。
                                  地域ごとの調書（dossiers/<region>/）は data/hist-admin-recon-<region>.js（`window.__HISTADMRECON_<REGION>`、
                                  js/border-coast.js の RECON_REGIONS）に分かれ、`--region <region>` で単独に組む（同 §5）。
                                  siberia の束には北樺太とウツク郡、および日本軍政と法的帰属の異なる北樺太の期間を収録する。
                                  部品の集合が当時の土地を持たない所は scripts/histrecon/annex/<KEY>.json が別の集合から足す（scripts/histrecon/annex.mjs）。
                                  部品は Natural Earth admin-1（全精度）・RISTAT 1897 年の郡・国土数値情報 N03 1920 と e-Stat 2020 小地域。
                                  生成は scripts/build-hist-admin-recon.mjs、門は `npm run check:histrecon`（正本 docs/HIST-RECONSTRUCTION.md）
data/hist-coverage-holes.json     歴史地図の**穴**の観測（目標値ではない）。測った 18 年それぞれで、第1級区分が
                                  丸ごと描かれていない政体ごとに、その記録の無い土地の下にある**現代の国**と、
                                  そこが空いている**理由**（data/hist-admin-fill.js の `refused`・最後の発足より前・
                                  時代の記録が別の政体に置く…）。`reasons` に各理由の文。
                                  `node scripts/hist-fidelity.mjs --update` が書き、門は出荷済みの束と一致しなければ落とす
data/hist-claims.json             第1級の単位どうしが**同じ土地を同じ瞬間に**主張している組（ページが読む）。
                                  種類は js/hist-scale.js `claimKind`（継ぎ目・重複・係争）。js/time-admin1.js が
                                  その日付に両方が描かれている組を数え、レイヤー行の注記と Atlas に出す。
                                  `--update` が書き、門が測り直して一致を確かめる
data/hist-fidelity.json           歴史地図の**観測値**（目標値ではない）。`scripts/hist-fidelity.mjs` が
                                  出荷済みの束を測り直し、悪くなっていたら落第する門 `npm run check:histfidelity`
                                  の正本。3 つ——①上流が述べていない span の件数（**0 でなければ落第**）
                                  ②**同じ土地**を同じ瞬間に 2 つの単位が主張する組（継ぎ目 / 重複 / 係争）
                                  ③**0.25° の陸地格子**で測った年ごとの被覆（セル数と面積重み）と、0%／一部だけ／丸ごとの政体数
                                  （紀元前 500 年から 2019 年までの 18 年）。`--update` で記録し直す
us-elections.json / us-states.json  米大統領選挙（60回・州別2,342行の得票と選挙人つき）
elections/                        各国の**国政選挙**（index.json＝polity・選挙・政党／`<版>.geo.json`＝選挙区の境界を**版ごとに**1つ／`<選挙>.res.json`＝結果）。scripts/elections/ の各パックが書き、scripts/build-elections.mjs が統合し、`--check` が形式と結合を毎回検証する。契約は scripts/lib/elections-schema.mjs
on-this-day.json                  **日付つき出来事の索引**——暦の日（MM-DD）ごとの、記録が日付をつけた出来事（CShapes の変化日・戦争の記録＝`days`）と、
                                  その横に Wikidata が述べる出来事（`events`：項目・日付を述べた属性・精度つき）。scripts/build-on-this-day.mjs が書き、--check が照合する（§8.6.3）
polity-arcs.json                  **政体の盛衰の索引**——地図が描く名前ごとの、記録が変える瞬間ごとの描画面積（km²・描いた記録）、最大の描画面積の年と枠、
                                  Wikidata 項目。scripts/build-polity-arcs.mjs が地図のコード（history-pages.mjs mapReader）で書く（§7.4c）
world-flows.json                  **世界とのつながりの表**——国（Natural Earth の位置と名前、表に無い DESA の地域は位置なし）と、UN DESA International
                                  Migrant Stock 2024 の出身国 × 居住国の年央ストック（1990〜2024 の 8 時点・欠けは null）と DESA が述べる合計。
                                  scripts/build-world-flows.mjs が書く（`--check` あり・§7.3j）
weekly-earth.json                 ISO 週ごとの記録（USGS の M5.5 以上の地震・NASA EONET の自然現象）。scripts/build-weekly-earth.mjs が週を足し、既にある週は保つ。--check が形式を照合する（§8.6.4）
wars.json                         6つの戦争の記録（支配・戦線・作戦・種別・兵力と死傷／`scripts/build-wars.mjs` が書き、検証する）
religion.json / language.json     宗教の分布／言語の分布（国ごとの記録＋言語名・ISO 639-3・訳）
language-tree.json                Glottolog の分類全体（族・言語・国が指す標準／親・カテゴリ・存続状態）
language-aliases.json             名前解決の台帳——規則で決まらない名前を、理由つきで Glottocode に結ぶ
osm-space.json / osm-diplo.json   宇宙基地・地上局／外交公館の全球スナップショット
ocean-currents*.bin.gz / .json    海流の場
stars.bin / stars.json / deep-sky.json / planets/ / planets.json / moons.json /
  planet-names.json / small-bodies.json / spacecraft.json                星表・天体
basins_mrb.json                   主要流域
gibs-range.json                   GIBS 各プロダクトの実配信期間（二分探索で実測したもの）
world-basemap.jpg / .json         粗い全球衛星ベース
tle/                              衛星の軌道要素カタログ（定期生成の同梱スナップショット）
```

### 3.12 `supabase/` / `docs/` / `scripts/` / `tests/` / `.github/`

```
supabase/
  config.toml                     ローカル/CI 用（本番非接続）。⚠ Edge Function は全28本をここに宣言する
  migrations/*.sql                DB の唯一の設計図（102本）。本番変更は必ずここを通す
  seed.sql                        100% 合成のシードデータ
  tests/*_test.sql                pgTAP（構造 ＋ RLS/権限マトリクス ＋ 関数 ＋ 攻撃ケース ＋ 権限昇格 ＋ News Events ＋ 公開プロフィール表 ＋ 中継のレート制限 ＋ 監査の是正 ＋ エラー記録 ＋ 能力ベクトル ＋ SECURITY DEFINER の呼び出し権限 ＋ 出自の固定 ＋ AI の費用台帳 ＋ 匿名の直接書き込みの全数 ＋ 再受信の答え ＋ 匿名の利用統計 ＋ AI の日次カウンタは負にならない ＋ 組織からの相談と支援者の一覧 ＋ Atlas の調査ノート（本人だけ） ＋ ニュースの読み口（脈・日報・企業・取り込みの健全性） ＋ アカウントのデータ（目録・書き出し・マイプレイス） ＋ 見守る場所 ＋ 保存した地図と公開コレクション ＋ 地図ドキュメント（ツアー・回答の段） ＋ みんなの地図 ＋ クラスのセット ＋ 読者の手元での速さ ＋ 名前の正規化と提出の組み直し ＋ ★の写しの列 ＋ 管理者の権限は二要素のセッションだけ。37本）
  functions/<name>/index.ts       Edge Functions（28本。一覧と各本の役割は Architecture.md §6.2。
                                  usage-count/shape.js は関数の中の宣言で、ブラウザも import する）
  functions/ai-proxy/*.ts         ai-proxy は仕事ごとのモジュール（index.ts＝経路の表・ask.ts＝1 回の要求・
                                  tasks/<task>.ts＝タスク 1 つ・tasks/all.ts＝登録の 1 行ずつ・config / turn /
                                  schema / media / provider-call / providers/* / models / replay）。
                                  構成の正本は docs/architecture/06-supabase.md §6.2
  functions/_shared/              関数ではないライブラリ（ai-provider.js / embedding-provider.js / atlas-persona.js / atlas-job-core.js / atlas-claim-evidence.js / atlas-evidence.js / atlas-job-runner.js / ai-quota-class.js / atlas-server-caps.js / atlas-compute-client.js / atlas-cap-classes.js / aviation-codec.js /
                                  aviation-model.js / news-cluster.js / news-entities.js / news-history.js / news-backfill.js / news-geo-prompt.js /
                                  news-ingest.js / newsgeo.js / radiation-sources.js /
                                  rate-limit.js / relay-guard.js / volcano-parse.js / web-browse.js / web-render.js / web-render-network.js / web-session.js / who-don-extract.js /
                                  bbox.js / read-budget.js / connection-policy.js / connection-vault.js / connection-gateway.js / client-error-shape.js /
                                  fetch-relay-policy.js / gis-fetch-policy.js / gis-headless.js / gis-units.js / gis-input-fetch.js / gis-loader.js / mcp-relay-policy.js / ai-ledger.js / ai-usage.js / ai-stream.js /
                                  atlas-grade-schema.js / site-origin.js / plans.js /
                                  inquiry-shape.js〔組織からの相談の語彙・上限・返信先の規則。org-pages.mjs も読む〕・
                                  correction-shape.js〔地図の誤り報告の語彙・上限・検証規則・受付番号とそのハッシュ。カードと関数と生成器が読む〕 /
                                  place-watch.js〔見守る場所の判定——近さ・強さ・新しさ。今はページだけが読む。将来のサーバー評価が同じ規則を使うためここに置く〕 /
                                  supabase-keys.js〔project key の唯一の読み手。新しい secret・publishable key を優先し、旧 JWT はフォールバック〕 / world-graph-identity.js〔対象の同一性の判定と更新の差分。純粋〕 / world-graph-ports.js〔港湾の面の取り込み＝Wikidata・UN/LOCODE・Eurostat を識別子で結ぶ純粋なモジュール。Edge Function と node の検査が同じものを読む〕 /
                                  atlas-input-limits.js〔Atlas の 1 手の入力の大きさ——ページの予算〈文字と item〉と ai-proxy の柵を 1 つの物に並べる。ページの Atlas のループと ai-proxy が import する〕 /
                                  great-circle.js〔大円距離 `haversineKm`（地球半径 6,371 km）の唯一の実装。ページと関数が import する〕）
                                  ⚠ site-origin.js は**本番のアドレスの唯一の置き場**（`CUSTOM_DOMAIN` が
                                  変える値）。ブラウザ・Edge Function・スクリプト・テストが import し、
                                  workflow は scripts/site-url.mjs 経由で読む（domain-portable）
                                  ⚠ plans.js は**プランで変わる値の唯一の表**（AI の 1 日の質問数・用語解説数・
                                  監視の件数・購入できるか）。ai-ledger.js の PLAN_LIMITS はその 1 列で、
                                  **ブラウザも import する**（js/supporter.js。写しを作らない・supporter-funnel）
                                  ⚠ atlas-grade-schema.js は ai-proxy `atlas_grade` の形・予算・
                                  **採点 provider の規則（答えている provider とは別）**で、評価側の
                                  scripts/atlas-eval/grade.mjs も同じファイルを import する
                                  ⚠ ai-ledger.js は AI 枠の**唯一の台帳の扉**（プラン表・アカウント解決・
                                  consume/refund/settle/record。ai-proxy が通る）、
                                  ai-usage.js は 3 社の使用量を 1 つの形にする純関数と Anthropic の
                                  prompt cache の印（ai-one-ledger）、ai-stream.js は提供元の SSE を
                                  **プレビューとして流しつつ、非ストリームと同じ本文へ畳み戻す**（Atlas のターンだけ）
                                  ⚠ fetch-relay-policy.js も**ブラウザが import する**（js/proxy-fetch.js。
                                  許可表の写しを作らない・own-fetch-relay）
                                  ⚠ client-error-shape.js は**ブラウザも import する**
                                  ⚠ ai-provider.js は有料の提供元への**唯一の扉**（既定モデルの表・
                                  関数ごとのプロジェクト全体の 1 日の天井・本文を運ばない失敗）
                                  （js/client-error-report.js。写しを作らない・client-error-log）
                                  ⚠ news-cluster.js は**サーバー専用**——クライアントの
                                  バンドルに入れない（docs/NEWS-EVENTS.md §5）
docs/
  architecture/<NN>-<slug>.md     現状仕様書の章（1 章 1 ファイル・節番号は Architecture.md と同じ）。
                                  「§ → ファイル」の表は Architecture.md（案内図）が持つ
  TESTING.md                      テストの分類と走らせ方
  RELEASE.md                      リリース手順（**配信方法の正本**）
  MONITORING.md                   監視と、鳴ったときに見る場所
  INCIDENT-RESPONSE.md            本番障害・セキュリティ事故の runbook
  DATABASE.md / MIGRATIONS.md / DATABASE.md / BACKUP-RESTORE.md / INCIDENT-RESPONSE.md
                                  DB の構造・変更手順・権限テスト・バックアップ・事故対応
  SECURITY-ARCHITECTURE.md        脅威モデル・データフロー・CSP（**セキュリティの正本**）
  TESTING.md             セキュリティ検査の走らせ方
  AREA-MONITORS.md                見守る場所の設計ノート（旧・地域監視は撤去済み）
scripts/
  serve.mjs                       依存ゼロの静的サーバ（GitHub Pages と同じ配信＝gzip も含む）
  landing.mjs                     紹介・授業ページ（en と ja/）・sitemap.xml・robots.txt の**生成器と門**。文は
                                  landing-text.mjs、見本は js/showcase.js、数字はその持ち主のファイルから読む（§8.6）
  landing-text.mjs                紹介・授業・用途別（news-map / embed-map）・開発者向け（developers）ページの文の唯一の写し（en + jp）
  public-api.mjs                  **オープンデータの静的 API**（api/v1/）の生成器——台帳（data-governance.mjs rightsTable）が述べる
                                  ライセンスを LICENCES の語彙で読み、再配布を許すものだけを出す。vite.config.js の publicApiPlugin が
                                  ビルド時に走らせ、developers.html の表も埋める。`--stats` で出す／出さないを印字
  brand.mjs                       **ブランドの書き出しと門**——index.html の head・docTitle/docDesc・manifest・README の
                                  タグライン・docs/marketing/ の 2 本を brand-text.mjs から書く。`--print <id>` で投稿の完成形（§8.6.2）
  brand-text.mjs                  タグライン・説明・ポジショニングの唯一の写し（en + jp）
  launch-text.mjs                 チャネル別のローンチ投稿の下書き（投稿はしない）
  history-pages.mjs               歴史地図の入口ページの生成器——js/time-borders.js を Node で動かし、地図が描く名前を
                                  地域 × 日付で書く。vite.config.js の historyPagesPlugin がビルド時に子プロセスで走らせる（§8.6.2）
  history-pages-text.mjs          入口ページの文の唯一の写し（en + jp）
  build-on-this-day.mjs           data/on-this-day.json（日付つき出来事の索引）を書く——地図のコード（history-pages.mjs mapReader）で CShapes の変化日と
                                  その前日を比べ、戦争の記録の出来事と合わせて暦の日ごとに。Wikidata の出来事は下の写しから。`--check` で記録と照合（§8.6.3）
  build-polity-arcs.mjs           data/polity-arcs.json（政体の盛衰の索引）を書く——地図のコード（history-pages.mjs mapReader）で Cliopatria が変わる年と
                                  1689〜2019 年の毎年 7 月 1 日を読み、名前ごとに描かれた面積を記録つきで。`--check` で束と照合、`--show <名前>` で 1 件（§7.4c）
  build-world-flows.mjs           data/world-flows.json（世界とのつながりの表）を書く——UN DESA International Migrant Stock 2024 の Table 1 を
                                  Natural Earth の国に M49 で結ぶ。表に無い地域は落とさず位置なしで残し印字する。`--check` で上流と照合（§7.3j）
  fetch-world-events.mjs          索引が運ぶ Wikidata の出来事を取る（選んだ記事 → 項目 → 日付・精度・場所・名前・説明）。日付を述べない項目は
                                  落とし、史実と矛盾する値は理由つきで拒む。写しは scripts/time-index/wikidata-events.json（生成器はネットに出ない）
  on-this-day-pages.mjs           この日の歴史地図の静的ページ・カードの絵・sitemap の生成器（onThisDayPagesPlugin）と、
                                  `--queue` の投稿の下書き（承認待ち。投稿・送信はしない）
  on-this-day-text.mjs            そのページと下書きの文の唯一の写し（en + jp）
  country-pages.mjs               国別の入口ページと sitemap の生成器（countryPagesPlugin）——国の集合と行は public-api.mjs、
                                  枠は js/country-extent.js、地域は history-pages.mjs REGIONS、出来事は data/on-this-day.json（§8.6.4）
  country-pages-text.mjs          そのページの文の唯一の写し（en + jp）
  year-pages.mjs                  年ごとの世界地図の生成器（yearPagesPlugin）——年は記録から規則で選び（chooseYears）、名前と絵は
                                  history-pages.mjs mapReader、出来事は data/on-this-day.json（§8.6.4）
  year-pages-text.mjs             そのページの文の唯一の写し（en + jp）
  polity-pages.mjs                政体の盛衰の入口ページ・カード・sitemap の生成器と `--queue` の投稿の下書き——政体と事実は
                                  data/polity-arcs.json を js/polity-arc.js で読み（身元の確認を通った同じ Wikidata 項目の名前は 1 ページ・別名は旧アドレスで
                                  canonical を統合ページへ・`--list` が検証待ちを列挙）、カードの形は history-pages.mjs mapReader（§8.6.4）
  polity-pages-text.mjs           そのページと下書きの文の唯一の写し（en + jp）
  polity-choice.mjs               政体ページのアドレス・一覧・sitemap の名前と Vite プラグイン（polityPagesPlugin）——生成器を import しないので
                                  history-pages.mjs・year-pages.mjs・vite.config.js が循環なしに読む
  lib/world-svg.mjs               世界の絵（Equal Earth・SVG）を記録の輪郭から描く——表示のための簡略化と日付変更線の処理
  build-weekly-earth.mjs          data/weekly-earth.json を書く——USGS FDSN と NASA EONET に 1 回ずつ訊き、終わった週を足す（無人の定期更新の名簿）（§8.6.4）
  weekly-earth-pages.mjs          今週の地球の静的ページ・Atom フィード・sitemap の生成器（weeklyEarthPagesPlugin）と、`--queue` の投稿の下書き
  weekly-earth-text.mjs           そのページ・フィード・下書きの文の唯一の写し（en + jp）
  lib/map-card.mjs                リンクのカード（1200×630 PNG）を国境の記録から描く——走査線の塗り・Inter の数字・node:zlib の PNG
  org-pages.mjs                   組織向けページ・相談フォーム・支援のページ（en と ja/）と admin-inquiries.html の**生成器と門**
                                  （`--check`）。数字はその持ち主から読む（facts()・plans.js・EMBED_SIZES・purge の既定値）
  org-pages-text.mjs              そのページの文の唯一の写し（en + jp）。導入事例・料金・応答時間を書かない
  curriculum-kit.mjs              単元対応表の模型——data/curriculum-units.json をレジストリ（レイヤー・見本・ツアー・クエスト）に
                                  照らし（problems()）、リンクをアプリの codec で書き、「この単元のツアーを作る」の自作ツアーを作る（§8.6.5）
  brand.mjs                       **ブランドの書き出しと門**——index.html の head・docTitle/docDesc・manifest・README の
                                  タグライン・docs/marketing/ の 2 本を brand-text.mjs から書く。`--print <id>` で投稿の完成形（§8.6.2）
  brand-text.mjs                  タグライン・説明・ポジショニングの唯一の写し（en + jp）
  launch-text.mjs                 チャネル別のローンチ投稿の下書き（投稿はしない）
  history-pages.mjs               歴史地図の入口ページの生成器——js/time-borders.js を Node で動かし、地図が描く名前を
                                  地域 × 日付で書く。vite.config.js の historyPagesPlugin がビルド時に子プロセスで走らせる（§8.6.2）
  history-pages-text.mjs          入口ページの文の唯一の写し（en + jp）
  build-on-this-day.mjs           data/on-this-day.json（日付つき出来事の索引）を書く——地図のコード（history-pages.mjs mapReader）で CShapes の変化日と
                                  その前日を比べ、戦争の記録の出来事と合わせて暦の日ごとに。Wikidata の出来事は下の写しから。`--check` で記録と照合（§8.6.3）
  build-polity-arcs.mjs           data/polity-arcs.json（政体の盛衰の索引）を書く——地図のコード（history-pages.mjs mapReader）で Cliopatria が変わる年と
                                  1689〜2019 年の毎年 7 月 1 日を読み、名前ごとに描かれた面積を記録つきで。`--check` で束と照合、`--show <名前>` で 1 件（§7.4c）
  fetch-world-events.mjs          索引が運ぶ Wikidata の出来事を取る（選んだ記事 → 項目 → 日付・精度・場所・名前・説明）。日付を述べない項目は
                                  落とし、史実と矛盾する値は理由つきで拒む。写しは scripts/time-index/wikidata-events.json（生成器はネットに出ない）
  on-this-day-pages.mjs           この日の歴史地図の静的ページ・カードの絵・sitemap の生成器（onThisDayPagesPlugin）と、
                                  `--queue` の投稿の下書き（承認待ち。投稿・送信はしない）
  on-this-day-text.mjs            そのページと下書きの文の唯一の写し（en + jp）
  build-weekly-earth.mjs          data/weekly-earth.json を書く——USGS FDSN と NASA EONET に 1 回ずつ訊き、終わった週を足す（無人の定期更新の名簿）（§8.6.4）
  weekly-earth-pages.mjs          今週の地球の静的ページ・Atom フィード・sitemap の生成器（weeklyEarthPagesPlugin）と、`--queue` の投稿の下書き
  weekly-earth-text.mjs           そのページ・フィード・下書きの文の唯一の写し（en + jp）
  lib/map-card.mjs                リンクのカード（1200×630 PNG）を国境の記録から描く——走査線の塗り・Inter の数字・node:zlib の PNG
  showcase-capture.mjs            見本の地図のリンクと画面写真を、ビルドしたアプリ自身に作らせる（サーバと実ネットワークが要る）。
                                  授業ツアーの段（js/tours.js）のリンクも同じ関数で作る（`--shots <dir>` で確認用の写真）。
                                  `--serve dist` でこの実行の間だけ serve.mjs を立てて止める・`--only a,b`・`--thumbs` でギャラリー用の縮小を作る
  static-checks.mjs               構文・JSON・YAML・マージ衝突・秘密検出・HTML 参照の存在
  icon-glyphs.mjs                 **絵文字をアイコンに使わない**門（check:static の icon-glyphs）——配信物の文字列（cooked）・
                                  ページの文字・CSS の content にある Extended_Pictographic を拒む。例外は TYPOGRAPHIC（©・文中の矢印）、
                                  UPSTREAM（data/）、DECLARED（利用者が選んだアバター）で、どれも理由の文つき・古い宣言は誤り
  runtime-scripts.mjs             配信物が他 origin から読む <script> は integrity＋crossorigin を持つか、
                                  理由の文つきで UNPINNABLE に宣言されているか。CSP script-src の各ホストは
                                  使われているか CSP_ONLY に宣言されているか（acorn・両方向の照合。check:static が呼ぶ）
  csp.mjs                         **ページの script-src**——インライン <script> を本文の sha256 で許す（'unsafe-inline' 無し）。
                                  `--write` が逐語コピーのページへ書き、`cspHashesPlugin()` がビルド後の本文（スタンプ入り）
                                  で書き直す。門（check:static の script-policy）: 全ページに CSP・ハッシュの過不足・
                                  インラインのイベント属性ゼロ・data-im-* の名前が js/inline-actions.js と両方向に一致
  doc-facts.mjs                   **文書間の固定事実の照合**（§15.5）
  architecture-spec.mjs           現状仕様書の**在り処の唯一の実装**——章を docs/architecture/ から発見し、
                                  案内図の表から節番号を共有するファイルを導く（doc-facts の `arch-split`・
                                  `section-refs` と、仕様の文面を読むテストが同じ関数を使う）
  ledger-claims.mjs               この台帳の木が述べる本数・実在・「全件」の名簿を実体に訊く純関数（doc-facts の `ledger` 規則）
  atlas-catalog.mjs               **Atlas の操作カタログのゲート**（`PRODUCT.md` §3.4・ディスパッチャ ⇄ SYS）
  arch-files-check.mjs            §3 と js/ の突き合わせ。**どの段が js/ の話かは §3.x の見出しに訊く**
                                  （下の ⚠ を見よ）。以前は行頭の綴りで見分けて控除表で引いていた
  shared-roster.mjs               `supabase/functions/_shared/` の目録を名乗る一節を見つけ、実体と
                                  照合する**唯一の実装**（#R694）。`doc-facts.mjs` の `edge-shared`
                                  と `tests/process-doc-facts-edge-counts-checks.test.mjs` (#R694) が**同じ関数**を使う
                                  ——規則を書き写すと規則が2つになる
  doc-claims.mjs                  散文の中の数量が**何を数えているか**を、名詞修飾連鎖を左に歩いて
                                  答える（#R699）。`doc-facts.mjs` はこれに訊く。以前は主題と数を
                                  **手書きの区切り文字の集合**で結んでおり、その集合が規則の見える
                                  範囲を決めていた——集合の外の文は誤りとも正しいとも判定されず、
                                  **見られなかった**（`docs/README.md` の「16 本」が緑だった）
  build-maddison.mjs              `data/maddison.json` を MPD2020 から 1850 まで**延長**する（1900 以降は一字も書き換えない）
  build-culture.mjs               Factbook の「Religions」欄 → `data/religion.json`
  build-language.mjs              Factbook の「Languages」欄＋Glottolog → `data/language.json` /
                                  `data/language-tree.json`（`npm run build:language`・`npm run check:languages`）。
                                  ⚠ **名前は規則か台帳でしか解決しない**——どちらでもない名前はビルドを落とす
  lib/factbook.mjs                Factbook の読み取り（国名の対応・節の解析・年）を両方のビルドで1つに
  lib/glottolog.mjs               Glottolog の languoid 登録簿と、名前 → Glottocode の解決規則
  lib/cldf.mjs / lib/cldr.mjs     CLDF の取得とキャッシュ／ISO 3166 alpha-3↔2 と CLDR の領域データ
  build-wars.mjs                  `scripts/wars/` の記録 → `data/wars.json`。⚠ **証明できないものは書かない**——
                                  地名・gwcode・戦線が切る国・都市がどちらの側に落ちるかを全部検査する
  build-hist-places.mjs           Pleiades の固定した出典記録 → data/hist-places.json。ライセンス・集落型・
                                  座標・日付を検査し、既存の都市名変更と出典IDで重複を除く。
                                  --harvest は既存の歴史都市名収穫器が読む Pleiades 縮約キャッシュから導出、
                                  --check は固定した記録との完全一致をネットワーク無しで測る
  histplaces/pleiades-record.json 独立歴史地名の固定した出典証拠。名称・権利表記・集落型・代表点と、
                                  取得日・入力件数・入力ハッシュを保持する。手書きの地名一覧ではない
  build-hist-urban.mjs            Reba ほか（2016）の 3 つの CSV（figshare・md5 と sha256 を固定）→ data/hist-urban.json。
                                  表示窓は記録自身の「次に記載されるまでの間隔」の中央値、同一性は座標＋名前、他の地名記録とは
                                  相互最近傍＋共通名で結ぶ。--harvest は上流を読み直す、--check は固定記録との完全一致（check:histurban）
  build-sanctions.mjs             米 OFAC（sdn.csv・add.csv）・英国制裁リスト・EU 金融制裁リスト → data/sanctions.json。国名は
                                  lib/country-name-index.mjs（Natural Earth＋CLDR＋Wikidata の別名）に訊く。国連安保理リストは非営利条件のため読まない
  build-unga-votes.mjs            Voeten ほかの UNVotes.csv（Dataverse v32・CC0）→ data/unga-votes/。COW 番号で名前書きの行を結ぶ
  build-border-crossings.mjs      Overpass の barrier=border_control → data/border-crossings.json。各点に時間帯を点内判定で付ける
  lib/country-name-index.mjs      上流が文章で書いた国名 → ISO 3166-1 alpha-3。2 つの記録が別のコードを与える名前は解かない
  histurban/reba-record.json      都市人口の固定した出典証拠。3 表の空でないセルを文字列のまま・取得日・URL・md5・sha256。
                                  手書きの都市一覧ではない
  build-hist-cities.mjs           手書きの記録（`scripts/histcities/*.mjs`）と、上流から導出した記録の
                                  **和集合** → `data/hist-cities.json`（6474 都市／9241 の歴史名／125 か国）。
                                  ⚠ **手書きの 611 行は 1 件も落とさない**（`--check` が測る）——実測で、
                                  上流に同じ都市・同じ名前・同じ期間があるのは 4 割
  histcities/harvest.mjs          上流の収穫（Wikidata の SPARQL・Pleiades の JSON-LD・OHM の Overpass）。生成物は
  histcities/upstream.mjs         `histcities/derived-{wikidata,pleiades,ohm}.mjs` として
                                  記録ファイルの形で commit する（`--check` は無ネットワークで再現する）
  build-border-provenance.mjs     束が落とした出自の事実を `data/border-provenance-{ohm,clio,gaps}.json` に書く（ビルドの
                                  キャッシュを読むだけ・ネットワークに出ない）。`--check` は各索引の行が出荷中の束の行の指紋と
                                  一致するかを測る
  build-hist-clio.mjs             Cliopatria（固定したリリースと sha256）→ `data/hist-clio.js`、年別の枚 → `data/hist-eras-rest.js`、
                                  `--ohm-late` で 1886〜1923 年の OHM − CShapes → `data/hist-borders-late.js`。
                                  国境を精度の順に合成する引き算をここで 1 回だけ行う（Worker スレッドで並列・結果は入力の
                                  ハッシュでディスクに置く）。
                                  QID の同一性は `scripts/histclio/wikidata.json`、史実による名前の差し止めと
                                  土地の審査（最初の行より前の土地を政体へ戻す `ground`）は `scripts/histclio/review.json`。`--fetch`（ネットワーク）／既定（ビルド）／`--check`（オフライン）。
                                  `--coast-snap` は出荷中の記録から `data/hist-coast-snap.js` を作る（記録の海岸と本物の海岸線のあいだの陸を
                                  接する唯一の政体へ・`scripts/histclio/coast-snap.mjs`・Worker スレッドで並列）
  build-hist-eras.mjs             aourednik/historical-basemaps の `world_*.geojson` 54 枚 → `data/hist-eras.js`。
                                  上流の綴り誤りは審査台帳 `scripts/histeras/spelling.json` が訂正する（訂正先はコーパス自身が
                                  使う綴りに限る・上流の綴りは属性 `u`・`--spelling` で出荷物に当てる・`scripts/histeras/spelling.mjs`）。
                                  一覧は上流のディレクトリから発見し、年の規約（`bc323` → 天文年 −322）は
                                  1 関数だけが持つ。`--check` はそれを評価して照合する。
                                  ⚠ **`--check-upstream` はディレクトリを取り直し、出荷していない枚があれば
                                  落第する**（ネットワークが要るので夜間の CI だけ。上流が取り下げた枚は
                                  印字のみ・詳細は `docs/TESTING.md`）。⚠ **CLI は自分がプログラムとして
                                  起動されたときだけ走る**——import しただけで束を作り直すと、並列に走る
                                  他の検査の入力が書き換わる
  build-histnames.mjs             3 つの国境記録が描く政体名 → `data/histnames.json`。
                                  `--fetch` が候補・事実・クラス・QID ラベルを集め、既定が組み立て、
                                  `--check` が無ネットワークで再現して照合する。
                                  ⚠ **識別子・尺度・上流の説明文の 3 車線**で、規則は
                                  `scripts/histeras/match.mjs` を**import する**（写さない）
  histnames/langs.mjs             出荷する言語の**方針の正本**。問い合わせは常に 9 言語、
                                  絞るのは出荷だけ——`shipLangs()` を `all` に戻す 1 行で 9 言語へ戻る
  histnames/records.mjs           cshapes / hist-borders / era snapshot を**同じ census 行の形**に読む。
                                  規則を記録ではなく名前に付けるための土台
  histnames/prose.mjs             どの綴りが「名前」ではなく上流の**説明文**かを尺度で決める
                                  （Wikidata が項目を持たず、かつこの記録自身が 2 名前以上で
                                  小文字に使う語を含む）。⚠ 母集合は導出、訳語だけが手書き
  histnames/prose-text.mjs        その説明文の訳語。⚠ **一覧は導出されるので古くなれない**——
                                  分類器が見つけた綴りに行が無ければ**ビルドが落ちる**
  histeras/census.mjs             束から「どの名前を・どこに・いつ描いているか」を導く（訳す単位は
                                  feature ではなく**名前**——10,212 の feature に 3,028 の綴り）
  histeras/harvest.mjs            Wikidata の候補（英語のラベルと別名に**一致する項目を全部**。順位も
                                  先頭採用も無い）。⚠ ダッシュ・アポストロフィの字種違いは導出した
                                  異綴りでも訊く（上流は `Denmark-Norway`・Wikidata は `Denmark–Norway`）
  histeras/match.mjs              **純粋**な採否の規則——地理と年代で照合し、決め手が無ければ**拒む**。
                                  `tests/history-era-names-checks.test.mjs` (#R686) が**評価**する
  histeras/time-borders.mjs       `js/time-borders.js` を node で実体化する足場（手書きの名前表が
                                  何に答えるかを、ソースを読まずに**訊く**ため）
  histeras/coverage.mjs           手書きの表と束の表が、言語ごとに何件ずつ答えているかを印字する
                                  （表の正本は `data/histnames.json` の `byName.eras`）
  build-osm-ja-rejects.mjs        OSM の `name:ja` のうち、ラテン文字名の集落・行政区画に**漢字の意訳**が
                                  当たっている組を掃き出し、`js/place-labels.js` の生成ブロックへ焼く。
                                  ⚠ **訂正ではなく拒否**——正しい日本語名を発明せず、既存の鍵の並び
                                  （`name:en` → `name:latin` → `name_int` → `name`）に落とす。判定基準と、
                                  なぜ規則ではなく一覧なのかはスクリプト冒頭。⚠ **門にはしていない**
                                  （Overpass が要るので CI に置けない）。不変条件は
                                  `tests/place-labels-osm-ja-checks.test.mjs` (#R691) が基準を評価して測る
  build-hist-borders.mjs          OpenHistoricalMap の `admin_level=2` 境界関係 → `data/hist-borders.js`（1689–1885。
                                  **下限は導出**——記録が `data/cshapes.js` と同じだけの陸地を覆う年まで）。
                                  ⚠ **`--check` は再生成しない**——ビルドには CI に置けない約 400 MB の Overpass 応答が
                                  要るので、代わりに**同梱ファイルの不変条件**を測る（窓の中に収まっているか・リング番号が
                                  解決するか・日付の順序・英語名の有無・**窓のどの年にも描く世界があるか**）。
                                  `--fetch` が取得、無印がビルド、`--report` が被覆表。
  build-hist-admin-fill.mjs       同梱の Natural Earth 10m（data/admin1-world.json.gz）と Wikidata の発足日から
                                  `data/hist-admin-fill.js`。**上流が日付を述べ、その国が丸ごと日付を持ち、
                                  その年にその土地が1つの政体の中にあり、OHM と出版元の記録が黙っている**区間だけを出す。
                                  政体は読者が見る国境の合成（data/cshapes.js・hist-borders.js・hist-clio.js・hist-eras-rest.js。
                                  hist-fidelity の `politiesAt` と同じ）に訊く。
                                  `--check` は出荷バイトだけを見る（「1国は丸ごと答えるか1件も答えないか」を再導出）。
                                  Wikidata との結合は **ISO 3166-2 の全ランク**（preferred を優先・ISO が改番した
                                  旧コードも同じ項目に届く）、ISO が黙るときだけ **HASC（P8119）**。描かない国は
                                  `refused` に理由と件数を書く。⚠ P31/P131/P150 の開始日の修飾子は**発足ではない**
                                  ので読まない（実測で日本の床が 1946 年に動いた）。キャッシュの置き場は
                                  `INTMAP_HISTFILL_CACHE` / `INTMAP_HISTADMIN_CACHE`（worktree から原本の
                                  node_modules へ書かないため）
  build-hist-admin-surveys.mjs    scripts/histsurveys/ の収穫器（**発見する**）から `data/hist-admin-surveys.js` と
                                  `data/hist-admin-surveys-nc.js`。OHM に譲り（標本点の 25%・穴埋めと同じ割合と標本）、日付の精度が
                                  高い出版元から置いて後の出版元は譲り、記録が一部に答えた単位の 1 年未満の切れ端は落とし、
                                  出版元が述べない日を作らない。非営利の出版元は `-nc` の束へ。帰属表示は行を出した出版元だけ。
                                  `--fetch` が取得、無印がビルド、`--check` は出荷バイトだけを見る
  histsurveys/                    出版元 1 つにつき 1 ファイル（`SOURCE`＝出版元・ライセンス・引用文、`fetchRaw`・`harvest`・
                                  `admits`＝どの単位が第1級か）。`nrcan` `virtualshanghai` `ristat` `trfgis` `nejjar` `magis` `hgisindias`
                                  `newberry`（アメリカの州・準州）`transcultural`（heiDATA の 1926 年ソ連）。最後の 2 つはいま 0 行
                                  （その土地は OHM が答えている）
  build-hist-admin1.mjs           OpenHistoricalMap の `admin_level` 3–6 の境界関係 → `data/hist-admin1.js`
                                  （`--levels 3,4`）と `data/hist-admin2.js`（`--levels 5,6`）。**1 本の build が
                                  両方の層を焼く**ので、門も 1 本（`npm run check:histadmin`）。⚠ 出力の global は
                                  `--out` の綴りから導く——`--global` の既定値だった頃、第2級が `__HISTADM1` を
                                  名乗って第1級を置き換えた（#R604）。⚠ **`--check` は再生成しない**——OHM の
                                  3–6 抽出そのもの（28,211 relation・実測 3.4 GB）が要るので、代わりに
                                  **同梱バイトの不変条件**を測る（層は data/ から発見する。残余は docs/TESTING.md）
  build-hist-kuni.mjs             上流が持っていない日本の令制国 16 国 → `data/hist-kuni.js`。範囲は
                                  Asukana/Ryoseikoku_20230626_TSV（**CC0 1.0**）の 663 枚の z10 タイルを
                                  ベクタ化（1 セル＝経度 0.001373°≒112 m・セル境界を厳密に辿り→共線を潰し→
                                  半セルの Douglas–Peucker）、リングの入れ子は js/ohm-rings.js の `polysOf`、
                                  名前は **Wikidata（CC0）**の令制国クラス Q860290 から**ラスタの年に有効な
                                  ものだけ**を採る。⚠ **手書きの一覧を1つも持たない**——「OHM が既に持つ国は
                                  出さない」の判定は名前の表ではなく `data/hist-admin1.js` との join なので、
                                  上流に登録された日この build は自動的にその国を出さなくなる。
                                  ⚠ **`--check` は 130 MB のラスタを要求しない**（`npm run check:kuni`・
                                  残余は docs/TESTING.md）
  build-hist-tiles.mjs            リングプールした歴史記録を年で切ったタイルへ（dist/data/hvt/。vite.config.js の
                                  histTiles() がビルドのたびに走らせ、内容のハッシュで store に保持する）。索引は
                                  扉の job が答える head と全行の期間・チャンクの対応・バイト範囲、アーカイブは
                                  独立した gzip メンバー（JSON 1 行）の連結。並びは時間（区間木の段と桶→開始→終了）
                                  →場所。切ったものは扉の job で読み戻して記録と照合し、違えば失敗する。
                                  記録ごとに**箱ファイル**（`<名>.box.json`。行と時代の 1 枚の多角形ごとの外側へ丸めた箱）も書き、
                                  全座標が箱の中にあることを照合する（`verifyBoxes`）——扉の `contains` が候補の行だけを読むため
  place-history.mjs               地点を名指して「この場所の歴史」を出す（`--at <lng>,<lat>`・`--sites` は開発記録の 7 地点・`--json`）。
                                  ページの time-borders.js / time-admin1.js / place-history.js をそのまま実体化して束を読む
                                  （historical-verification.md §2-1 の「年と場所を名指して列挙する」の道具）
  build-border-coast.mjs          同梱の海岸線（`data/coastline.json.gz`）に照らして、歴史国境の各辺が国境か海岸線の
                                  写しかを印す → `data/border-coast.js`。⚠ **`--check` は全リングを再導出して突き合わせる**
                                  （上流不要）。`--report` が `INLAND_KM` を読み取る分布を、`--sweep <global> <年>` が記録ごとの帯
                                  （`RECORD_INLAND_KM`。いまは Cliopatria だけ 10 km）を読み取る測定を出す
  build-hist-courses.mjs          `scripts/histcourse/courses.json` の考証済みの区間を OpenStreetMap の川・城壁の形で取り、
                                  その区間を描く Cliopatria の辺（その記録の位置誤差の内側にあり、上位の記録の線でも
                                  例外地点でもないもの）を差し替える範囲を求める → `data/hist-courses.js`。
                                  `--fetch`（OSM・ネットワーク）／`--check`（同梱の束から全部を再導出・オフライン）／
                                  `--report`（年ごとの粗い弦の長さと差し替えた長さ）／`--measure`（位置誤差の実測）
  build-border-detail.mjs         同じOHM原典を既存形状と照合し、拡大表示用の詳細な境界線を
                                  data/border-detail/へ分割生成する。既存の補正形状・年代・身元は保持する。
                                  出版元の調査記録（HIST_ADMIN_GAPS の derived:false）は harvester を読み直し、
                                  同じ単純化で同梱の形が再現できた単位だけ、出版元の座標をそのまま詳細にする。
                                  審査で行が外れた層は `--reindex <set> --was <旧い束>` で索引だけを行の身元で付け替える（原典の再取得なし）。
  bordercoast/                    その部品（`water.mjs` 海岸線の記録から陸／海の判定と最寄りの水際までの距離）
  histborders/                    その部品（`fetch.mjs` Overpass の取得とキャッシュ／`geom.mjs` リングの縫合と簡略化。
                                  ⚠ 縫合は**前後両方向へ伸ばす**——片方向だと穴の開いた輪郭が種を置いた場所で刻まれ、
                                  実測でチリ 1861–1866 が18片に割れて最大の1片が「閉じない」として捨てられていた）
  wars/                           戦争の記録そのもの。`lang.mjs` 語彙・**種別 KINDS**・3種類の事実が何を主張してよいかの規則／
                                  `ww1.mjs` `ww2.mjs` `korea.mjs` `vietnam.mjs` `mideast.mjs` `yugoslavia.mjs` 支配・戦線・作戦
                                  （陣営表は各戦争が自分で持つ）／`places.mjs` 座標——戦域ごとの `places-<戦争>.mjs` を束ねる／
                                  `source.mjs` 組み立て
  master-sync.mjs                 **原本（main worktree）が merge 後の状態か**を見る（`npm run master:check` / `master:sync`）。
                                  原本の場所はハードコードせず `git rev-parse --git-common-dir` から導出する。
                                  ⚠ **branch を切り替えない。** 原本は「`main` の置き場」で作業場ではない
                                  （`AGENTS.md` §6）。`main` 以外にいるときは何もせず報告する。
                                  ⚠ **未コミットの変更が「邪魔か」を判定するのは git。** 早送りが触らない
                                  ファイル（かつては他セッションの `.claude/launch.json` が定番の例だった。#R338 で追跡から外した）は素通りさせ、実際に
                                  上書きになるときだけ `git merge --ff-only` 自身の理由を出して止まる。
                                  `--check` も「遅れている」と「汚れている」を分け、汚れは**警告**で exit 0。
                                  ⚠ **早送りだけ＝冪等**なので並行セッションが同時に走らせてよく、
                                  排他ロックを必要としない。
                                  ⚠ `npm test` には入れない——CI のチェックアウトは detached な PR ref。
                                  ⚠ **`--sync` は原本の `node_modules` も `package-lock.json` に合わせる**
                                  （早送りの後の**原本自身の** `deps-fresh.mjs --install` を呼ぶ——走っている master-sync は
                                  早送り前の版でありうる）。`--check` は食い違いを警告する。
  merge-driver.mjs                **生成物・台帳・件数の衝突を解く git の merge driver**。宣言は `.gitattributes`
                                  （手で書いた一覧を持たない）。`json`＝台帳をキーと要素で 3-way に合わせ、両側が
                                  動かした数は `intmap-clash` で決める（`sum` 両方の移動を足す・`upstream` main の値）。
                                  `regen`＝生成領域の中の衝突は main 側を取り、merge 後に `--finish` が生成器を走らせる。
                                  `tokens`＝手書きの文の衝突をトークン単位で解き直す（両側が動かした整数は両方の移動を
                                  足し、同じ場所への挿入は両方残す）。それ以外は普通の衝突マーカーで人に返す。
                                  ⚠ driver の実行中、作業ツリーは merge 後の木ではない（実測）——だから生成器は後で走る。
                                  `--install`（冪等。config は全 worktree 共通。`worktree.mjs` と `master-sync.mjs --sync`
                                  が呼ぶ）／`--finish`／`--pending`／`--list`。経緯は docs/AGENT-SETUP.md §12
  merge-train.mjs                 **溜まった PR を 1 回の CI で通す merge train**。auto-merge の付いた open PR を origin/main
                                  の上へ merge driver 込みで順に merge し、1 本の PR にする（`--plan`／`--build`／`--dry`／
                                  `--release`／`--close`）。載せたものは squash commit の `Merge-Train-Includes:` が述べる。
                                  使い方は docs/AGENT-SETUP.md §12
  deps-fresh.mjs                  **インストール済みの `node_modules` が `package-lock.json` の木か**を版ごとに照合する。
                                  全 worktree は原本の `node_modules` を junction で借りるので、ここが古いと
                                  ローカルの門は全部 CI と違う依存で走る（2026-09-26 実測 14 件）。`--install` は食い違うときだけ
                                  `npm ci` し、再確認し、Playwright のブラウザ（版ごとに固定・node_modules の外）も入れる。
  data-assets.mjs                 **git の外にあるデータ集合**（`data-assets.json`）の取得・検証・配置・公開。
                                  `pull`（`npm run data:pull`）／`verify`（`npm test` の最初の段）／`list`
                                  （USB ミラーが読む）／`unlink`（`worktree.mjs done`）／`materialize`／`publish`
                                  （`npm run data:publish`）。中身の sha256 の定義と、ストアが OneDrive の外である
                                  ことの強制はここが正本。⚠ 置けない・目録と違うときは集合と理由を言って exit 1
  migration-order.mjs             追加された migration が base の最新より**後に並ぶか**（check:static の規則 `migration-order`）。本番の
                                  `supabase db push` は記録済みより古い migration を適用しないので、並行 PR が同じ「次」を取ると壊れる
  admin-site.mjs                  運営コンソールを**自分の origin** 用に組み立てる（js/admin-auth.js を読むページと、それが読むものを発見。
                                  アプリのビルドはその専用ファイルを写すと止まる）。公開は .github/workflows/admin-site.yml
  site-url.mjs                    **本番のアドレス**（`supabase/functions/_shared/site-origin.js`）を import できない読み手
                                  （workflow）に印字し、正本以外に綴られていれば拒む（`check:static` の `site-address`）。
                                  `--write` は文書の `[site:<path>]: <url>` 定義を描き直す。Vite の
                                  `siteUrlPlugin()`（`og:url`・`dist/CNAME`）もここ
  release-state.mjs               **本番がどの組み合わせで走っているか**を 3 面（静的サイト・Edge Functions・
                                  DB migration）まとめて測る（`npm run release:state` / `release:check`）。
                                  ⚠ **判定は時刻ではなく配備されたソースの中身**（`supabase functions download`
                                  で取り寄せてバイトで突き合わせる）。merge 前に worktree から deploy すると
                                  時刻は必ず「ソースが新しい」と言うので、時刻は文脈としてしか使わない。
                                  ⚠ **名前を 1 つも手で書かない**——関数の名簿は `supabase/functions/` の実体、
                                  project ref は `src/vendor.js`、本番の URL は `supabase/functions/_shared/site-origin.js` から導く。
                                  ⚠ `npm test` には入れない（本番と資格情報が要る）。CI が証明できることは
                                  `tests/process-release-state-checks.test.mjs` (#R745)。
  worktree.mjs                    **セッションの作業場**（`status` / `new <slug>` / `done`）。`AGENTS.md` §6 が
                                  手作業で求めていた工程——branch・OneDrive 外の worktree・`node_modules` の
                                  junction・preview 設定——を 1 コマンドにする。原本の場所は `master-sync.mjs` と
                                  同じく `--git-common-dir` から導出。⚠ **番号を配らない**——識別子は slug で、
                                  `git worktree add -b feat/<slug>` が原子的な取得（同じ slug の 2 つ目は git が拒む）。
                                  branch・worktree・tests・記録が既に持つ slug と、番号で始まる slug は拒む。
                                  プレビューのポートは 4400〜4999 のうち、どの `launch.json` も使っておらず
                                  listen もされていない最小の番号（`PREVIEW_PORTS`）。`verified` は sha と件名の
                                  `(#PR)` を記録し、`status` は未了を PR 番号で述べる。
                                  ⚠ `done` は **`git worktree remove` のエラーを判定にしない**——原本の
                                  `.git/worktrees/` は OneDrive が掴んでいて消せないので、`prune` してから
                                  一覧に訊く。branch は `-d`、断られたら `origin/main` と**木を比べて**
                                  同一のときだけ消す（§5 は `--squash` で merge するので `-d` は必ず断る）。
                                  ⚠ `status` は**前夜の deep tier の判定**も出す（`scripts/deep-alarm.mjs` と
                                  同じ答え）と、晩の並びでの分類（`scripts/deep-history.mjs`）。
                                  `gh` が無い・未ログイン・オフラインは**黙って省略**し、
                                  6 秒で打ち切る——`status` は決して非ゼロで終わらない（#R304）。
                                  `new` と `status` は生成物の merge driver を clone の config に冪等に登録し
                                  （`merge-driver.mjs --install`）、merge が保留した再生成があればそう言う。
  build-report.mjs                **起動予算の計器**（vite プラグイン＋CLI）。束ね器（Rolldown）の最終グラフから
                                  eager（index.html のエントリ＋静的 import の推移閉包＝modulepreload
                                  される集合）と async を**導出**し、raw / gzip / brotli とモジュール別の
                                  内訳を `.perf/build-report.json` に書く（追跡対象外）。eager には起動経路が
                                  立ち上げる worker——`?worker&url` の worker アセットと、eager のモジュールが
                                  名指す emitted entry チャンク（MapLibre 6 の worker）とその閉包——も入る。
                                  ⚠ brotli は**2つの品質**を使う——ゲートが読む eager だけ 11、それ以外は 5。
                                  全部を 11 にするとビルドが 40 秒延びる（Cesium だけで 4.8 MB）。
  perf-budget.mjs                 **起動予算のゲート**（`npm run check:perf`・CI の静的 job）。
                                  eager・async（合計と chunk ごと）・dist の合計が各自の天井を持つ。
                                  基準は**天井のファイルではなく、その build が乗った `main` の実測**（CI が `main` の push ごとに
                                  artifact へ残す `--report`。`gh` で引く）。落ちるのは基準＋幅を**超えて増えた**ときだけで、
                                  増やす判断は dev-notes の `perf-growth:`、deploy 行は変更が git に足した配布バイトの分だけ許す。
                                  ⚠ `requests` と `modules` は**バイトではなく個数**なので幅 0。
                                  起動時の locale は英語（フォールバック）だけ——他が eager に入ったら赤。
                                  **携帯の起動の段**: 起動グラフのモジュールが名指す `data/…` を全部発見し、
                                  `js/boot-stage.js` に行の無いもの・何も指さない行を赤にする。boot 行の合計が
                                  `phone.bytes`／`phone.requests` の天井。実行時の数（操作可能時刻・long task・
                                  16.7 ms 超の割合）は `tests/perf-phone-ledger.json` の記録として印字する。**指の 3 相の判定は
                                  `check:smoothness`（`smoothness-check.mjs`）**。
  smoothness-check.mjs            **`npm run check:smoothness`**。携帯の指の 3 相（pan-touch / pinch-touch /
                                  pan-alerts-city）を閾値 `SMOOTHNESS`（ここが正本）で判定する。判定する量は
                                  **1 move あたりの主スレッドの仕事**（アプリの JS＋スタイル計算＋レイアウト、描画器の仕事を
                                  除く `mainMsPerMove` ≤ 10 ms・1 move の JS の p95 ≤ 16.7 ms）。fps・vsync 落ち・最悪
                                  フレームは描画器に依るので記録だけ。判定するのは
                                  `tests/perf-phone-ledger.json` の runner の記録（`interactionRunner`）。超えたら赤、記録が無い・
                                  別条件・runner でない・別 commit はそう述べる。CI の必須の門
  build-ne-countries.mjs          Natural Earth admin-0 の 3 縮尺を**固定コミット**から読み、`data/ne-countries/` に
                                  可逆形式で書く（`js/ne-countries.js` が符号化も復号も持つ）。`--check` はオフラインで
                                  全ファイルの復号・再符号化の一致・固定コミットを確かめ、`--cache <dir>` に上流があれば
                                  上流との深い一致まで確かめる
  typecheck.mjs                   **型検査のゲート**（`npm run check:types`）。同梱の typescript で
                                  `tsc --noEmit -p tsconfig.json` を走らせ、その終了コードを返す。typescript が
                                  入っていなければ「`npm install` が要る」と言って落ちる（退行と区別するため）
  fetch-deadlines.mjs             **期限の無い `fetch()` の門**（`npm run check:static` の `fetch-deadline` 規則）。
                                  `js/`・`src/` の大域 `fetch(` で options に `signal` の無いものを構文木から探し、
                                  1 件でもあれば行番号つきで赤にする（台帳は無い）。除外は理由の文つきの `EXEMPT` だけ
  control-names.mjs               **名前の無い操作要素の門**（`npm run check:static` の `control-names` 規則）。
                                  記号・アイコンだけで aria-label / title の無い button と、ラベルの無い
                                  input / select / textarea を、`js/`・ルートの `*.html` のマークアップと構文木から
                                  探し、1 件でもあれば行番号つきで赤にする（台帳は無い——既存の欠陥も免責しない）
  z-layers.mjs                    **重なり順の台帳**（`npm run check:static` の `z-layers` 規則）。css/intmap.css の
                                  全 z-index を :root の `--z-*` で解決した順序列を `tests/z-layers-baseline.json` と
                                  完全一致で照合し（描画順が動けば落ちる）、`css/`・`js/`・`*.html` に残る
                                  数値リテラルの z-index をファイルごとに両方向で ratchet する
  outbound-hosts.mjs              **ブラウザが通信しうるホストと、それを述べるプライバシー §4 の照合**
                                  （`npm run check:datagov` の `outbound-disclosed` 規則。門は data-governance.mjs が走らせる）。
                                  `js/`・`src/`・ルートと `vite.config.js` の STATIC_ASSETS が配る `*.html`
                                  （`ja/`・`s/` を含む）・`sw.js`・`css/` の**文字列とテンプレートの
                                  リテラルだけ**を acorn で読み（コメントは要求ではない）、`+` で組み立てた URL も
                                  1 本として読む。scheme はネットワークのホストを名指すもの全部
                                  （`http(s)`・`ws(s)`・`ftp`）で、受け取る API（WebSocket・EventSource・
                                  sendBeacon・`import()`・Worker）を問わない。`<a href>`・XML 名前空間・`window.open`・DATA_SOURCES の `u`・
                                  licence を述べる記録の `url` は文脈から機械的に「リンク」とする。
                                  `node scripts/outbound-hosts.mjs` でホストごとの一覧を出す
  outbound-hosts.json             上の台帳（追跡対象・手で書く判断）。ホストごとに `what`・`sends`（符号＋補足）と、
                                  `disclosure`（§4 の en と jp の両方に実在する語句）か `link`（要求しない理由）か
                                  `dormant`（`index.html` の `window.<SWITCH>=false`）か `removedBy`（撤去中）の 1 つ
                                  ＋ 要求される行は代表の `probe: { url, expect?, why? }`（`check:datagov` の `probe-declared` 規則）
  upstream-liveness.mjs           **上流ホストの死活**。上の台帳の `probe` を並列に 1 回ずつ訊き、alive / refused / dead /
                                  unobserved に分類して JSON と Markdown を出す。失敗だけを後でもう一度訊く。`--previous` で
                                  前夜と比べ、`--fail-on-transition` は up→2 回続けて down の回だけ exit 1。`--check` は宣言だけ
  build-service-status.mjs        `data/service-status.json` を作る。最新の `upstream-liveness` artifact と `atlas-eval.yml`
                                  の実行記録を gh で読み、言うことが変わったときだけ書く。読めなかった半分は `null` と理由
                                  毎晩の結果を `history` に畳み込む（`advanceHistory`・`--backfill` で残っている結果から埋める）、
                                  選挙の上流の言葉は宣言から（`readerLedger`）、`atlas-eval-offline` を件数に（`offlineSummary`）、
                                  読者の手元での速さを `field-speed.mjs` から（`fieldSpeed`）
  field-speed.mjs                 **読者の手元での速さ**——公開の読み `public.field_speed()` を頁めくりで読み（鍵は `src/vendor.js`
                                  から）、版と端末ごとの分位（半数・4 人に 3 人が何秒以内か）と、よく測れた最新の版が前の版より
                                  遅いか（`judge`・帯 300+ どうしで 10 ポイント）を出す。状態ページの文（en / jp）も `sentences()` がここで作る。
                                  `build-service-status.mjs` と `worktree.mjs status` が読む
  whats-new.mjs                   **更新情報**——dev-notes/ の `newsen`/`newsjp` から `whats-new.json`・`updates.html`／`ja/updates.html`・
                                  Atom（`updates.xml`／`ja/updates.xml`）・`sitemap-updates.xml` を build 時に dist/ へ（`whatsNewPlugin`）
  connection-ledger.mjs           `data/connection-ledger.json` を、ホスト台帳（outbound-hosts.json）から導出して書く／照合する（security-next）
  device-storage-ledger.mjs       ブラウザのコードの保存の書き込み（setItem・indexedDB.open・caches.open）を acorn で全部見つけ、名前を束縛
                                  （const・連結・テンプレート・オブジェクト・関数の戻り値・モジュールをまたぐ包み関数）で読み、
                                  `device-storage-words.json` の語と合わせて `data/device-storage-ledger.json` を書く／照合する（wave4-security）
  device-storage-words.json       ブラウザに保存する名前ごとの種類と読者向けの語（en/jp）。ライブラリが自分の名前で書くもの（ログインの
                                  セッション）は `libraries` に、その名前を作るソースの行とともに
  offline-sources.mjs             `data/offline-sources.json` を、ホスト台帳（outbound-hosts.json）の `offline` から導出して書く／照合する
  lib/release-files.mjs           公開された build-info と配備契約の形式・SHA・関数名簿を照合する。Pages smoke・AWS 公開・配備観測で共用。
  lib/nightly-status.mjs          夜間ジョブの記録を値にする 1 か所——`readerUpstreams`（読者向けの上流の要約）・
                                  `atlasEvalState` / `atlasEvalLine`（最後の成功・最新の回が何も測っていないか・失敗した段の注記）。
                                  `build-service-status.mjs` と `worktree.mjs status` が読む
  lib/upstream.mjs                上流の応答の**判定 1 つ**（`classify`）と、builder が使う `fetchChecked`（非 2xx・空・
                                  JSON でない・スキーマ違反を拒む。再試行は dead と 429 だけ）
  lib/upstream-cadence.mjs        上流ごとの**更新周期**と根拠（observed / expires / canon）を 1 回だけ。builder の
                                  `GOVERNANCE` はこれを展開する（`check:datagov` の `freshness-stated`）
  data-unbuilt.mjs                **builder の居ない束**の宣言（出自と周期）。実行しても何もしない——門が静的に読む
  data-refresh.mjs                期限の来た束の**無人の取り直し**。`autoRefresh` を宣言した builder だけを、宣言された
                                  周期で期限が来たときに走らせる（`tle-refresh.yml` の 1 段。引数なしは計画の表示だけ）
  global-surface.mjs              **共有窓口の広さのゲート**（`npm run check:surface`）。`IM_HOST` の項目と
                                  `js/`・`src/` が `window.*` に代入する公開名を**名前で**
                                  `tests/global-surface-baseline.json` と両方向に照合する。行数の天井の代わり。
                                  読み手の無い公開名（`unread`・`unreadPublications`）も名前で照合する。
                                  コメント・文字列・正規表現を消すのは acorn の字句解析（`codeOnly` を export）。
  export-readers.mjs              **export に読み手が居るか**の導出（`tests/layer-boot-graph-checks.test.mjs` #R175 ③ が読む）。読み手は
                                  `js/`・`src/`・`scripts/`・`tests/` の名前付き import・namespace・
                                  dynamic import の 3 形。
  mobile-trace.mjs                **2つのエンジンで1本のトレースを取る計器**。指の 3 相は携帯の条件
                                  （`--cpu 4 --engine chromium`）で `smoothness-check.mjs` の `SMOOTHNESS` に照らし、
                                  reps の中央値が超えたら **exit 1**（`npm test` には入らない——GPU と `.frame-cache/` が要る）。
                                  起動→最初のpan→最初のzoom→暖機→気象ON→警報ON を 1 本で走らせ、
                                  Chromium と **WebKit**（＝iOS Safari と同じ JavaScriptCore＋WebCore）
                                  を同じ機械・同じ再生バイトで並べる。⚠ **CPU スロットルは CDP のみ**
                                  なので既定は `--cpu 1`＝**両腕とも素**（片方だけ絞ると比較が壊れる）。
                                  ⚠ これは**エンジンの比較であって携帯の数字ではない**。
                                  サーバは自分で起動・停止し、`.frame-cache/` は
                                  `frame-profile.mjs` と**共有**する（別々に育てると腕がキャッシュの分だけ違う）。
                                  ⚠ **3つの相 (`pan-touch` / `pinch-touch` / `pan-alerts-city`) だけは
                                  `Input.dispatchTouchEvent` で本物の指を出す**（他は camera 命令なので
                                  touchstart も touchmove も起きず、アプリと MapLibre の touch 経路が
                                  一度も走らない）。この相だけが **touchmove 1回あたりの
                                  `getBoundingClientRect` / `getComputedStyle` 回数**と
                                  **touchmove →次フレームの遅延**を出す。CDP は Chromium だけなので
                                  WebKit 側には**この相が無い**（0 ではなく「無い」と印字する）。
                                  各相は 16.7 ms を超えたフレームの割合（`over16_7Pct`）と vsync を落とした割合
                                  （25 ms 超・`missedVsyncPct`）も出す。`--ledger` は Chromium の指の 3 相を
                                  `tests/perf-phone-ledger.json` の `interaction` に書く（`frame-profile.mjs --boot --ledger`
                                  が `boot` を書く。GitHub の runner（`.github/workflows/mobile-smoothness.yml`）で測った分は
                                  `interactionRunner` に書き、`check:smoothness` が判定する。手元の分は `interaction`＝帰属用で判定しない）。
                                  描画器（runner は SwiftShader）を記録に書く。
                                  携帯の条件でない run は書かない。`--no-ping` は計器自身の ping ループを外して測る。
  layer-sweep.mjs                 **全レイヤーを 1 つずつ同じ指で測る計器**（ゲートではない）。
                                  `#layer-dropdown` の checkbox 全部（＝レイヤーの唯一のレジストリ）を
                                  1 行ずつ ON → 待機 → 指パン＋ピンチ → OFF → 待機と回し、基準値との
                                  **限界費用**（busy・fps・worst・placement/render/decode）と、**地図が
                                  止まっている間の試行回数**（fetch・`styledata`・`setData`／秒）、
                                  **OFF にした後の残り**を 1 行に出す。待機中の試行が積み上がる行が
                                  「失敗した取得を取得したと数えなかった」形（`DEV-NOTES.md` #R499）。
                                  既定 ON の行は OFF にして測る（Δbusy が負＝既定の地図がそれに払って
                                  いる分）。基準値は 3 回の中央値で、`--rebase` 行ごとに取り直す
                                  （ブラウザは暖まるほど速くなる）。床（アプリのレイヤー全部非表示）は
                                  **最後に**測る。指・起動・スナップショットは `mobile-trace.mjs` から
                                  import する（写しを持たない）。
  lib/layer-descriptor.mjs        **レイヤーとは何か** — 1 レイヤー＝1 宣言（js/layers/<id>.js）に書ける欄・宣言の検査・
                                  宣言の集合からレイヤー欄の SHELVES を導く関数。ブラウザには配らない（導出は生成時に済む）
  layer-descriptors.mjs           レイヤーの宣言の**索引と門** — js/layers/ を発見して js/layer-manifest.js の生成領域を書き（`--write`）、
                                  宣言の形・棚・位置の重なり・索引の鮮度・結び目（registry・state・commands・atlas・
                                  sources・lazy・label・pkg）をそれを持つ登録簿と照らす（`--check`）。`--report` は主張されない登録。
                                  生成領域にはレイヤー・パッケージごとの literal な動的 import（PACKAGES）も書く
  layer-packages.mjs              **js/data-layers.js は小さくなるだけ**（check:static の `layer-packages` 規則）— 名前で切り替える行・
                                  行数・window への代入数を tests/data-layers-baseline.json と両方向で照らす。新しい分岐と、`pkg` を
                                  持つ行の分岐は赤。`--update` は下げるだけで、上げることを拒む
  layer-descriptor-migrate.mjs    **移行の記録**（ゲートではない）。手書きの manifest の SHELVES を 1 レイヤー 1 宣言に分け、
                                  注記を行と棚へ運び、登録の証拠から結び目を書いた（`--rev 281e584c`）
  lib/layer-derived.mjs           レイヤー欄の読み手が受け取る全部を 1 つの値にする（移行前後のバイト一致の比較に使う）
  layer-manifest-extract.mjs      **移行の記録**（ゲートではない・layer-manifest）。移行前のビルドを起動して
                                  `#layer-dropdown` の全行を読み、1 行ずつ新しいページで ON にして
                                  `IntMapLazy.need` を観測し、`js/layer-manifest.js` の SHELVES を書いた。
                                  GROUPS と index.html の行は移行後には存在しないので `--rev <移行前の commit>`
  view-matrix.mjs                 **{ベクタ, 衛星}×{平面, globe} の 4 条件＋日付変更線セル**に同じ指を
                                  当てる計器。切替はアプリ自身の命令（`view.base.*` / `view.proj.*`）。
                                  5 つ目のセルは MapLibre 5.24 で記録した既知の欠陥（globe・pitch>40°・z>5・
                                  日付変更線越し）の再現条件で、そこだけ遅ければレンダラの費用。
  phase-profile.mjs               **指が動いている間（または静止中）に誰が走っているか**を CDP の
                                  サンプリングプロファイラで関数ごとに出す。mobile-trace の `other` 列
                                  （どのバケツでもない時間）の中身を名指しする計器。`--with` でレイヤーを
                                  ON にし、`--zoom` で読者が会う場所へ寄せ、`--rest <ms>` なら指を出さず
                                  静止中を測る。⚠ minify 済みの束では名前が1文字なので
                                  `npx vite build --minify false --outDir dist-dev` と `--dist dist-dev`。
  trace-probe.js                  上の**ページ側の計器**（`addInitScript` で最初のスクリプトより前に入る）。
                                  ⚠ **アプリではない**——`js/` も `src/` も import しない
                                  （`tests/process-mobile-trace-instruments-checks.test.mjs #R387 ⑤` が出荷経路への混入を落とす）。
                                  入れ子を差し引いた **self time** で placement / render / mapRender /
                                  texUpload / bufUpload / decode / workerPost / workerRecv を数え、
                                  **MessageChannel の ping ループ**で `longtask` 観測器を持たない
                                  WebKit でも主スレッドの詰まりを測る。
                                  ⚠ **付かなかったフックは 0 ではなく「不在」**として報告する。
  map-motion.mjs                  **地図の動きの質**の計器（ゲートではない・map-motion）。ホイール・ドラッグ＋慣性・
                                  ダブルクリック・指のパン／ピンチ／ダブルタップを 60 Hz の実入力（CDP）で与え、
                                  フレーム間隔・**軌跡の滑らかさ**（速度の段差・離した瞬間の速度比）・long task／LoAF・
                                  動作中に走る listener を**登録元のファイル名**で（ビルドの source map 経由）・
                                  ラベルの配置回数と点滅・タイルの待ち・`<html>/<body>` への書き込みを出す。
                                  `--dist before,after` で 2 つのビルドを**同じ分の中で交互に**（ABBA）測り、
                                  機械の負荷（CPU busy %）を毎回添える。手順は `docs/TESTING.md`。
  map-motion-lib.mjs              上の計器と `tests/map-motion.spec.js` が共有する手順と算術: 一定の拍の入力
                                  （`paced`）・身振りの表（`GESTURES`）・解析（`analyse`）・
                                  **レンダラの時刻で走らせる**身振り（`virtualRun`／`PLANS`。`maplibregl.setNow` で
                                  時計を止め 1/60 秒ずつ進める——GPU の無い runner でも 60 Hz の軌跡になる）。
  map-motion-probe.js             上の**ページ側の計器**（`addInitScript`）。rAF・DOM 入力・レンダラのイベントの
                                  listener を登録時のスタックつきで包んで時間を数え、symbol placement と描画を
                                  分け、ラベルの表示状態の反転と 600 ms 以内の戻り（点滅）を数え、毎フレーム各ソースの
                                  理想タイルを くっきり／ぼやけ（祖先で代用）／空白 に分けて数える。⚠ アプリではない。
  engine-coupling.mjs             レンダラ脱依存のゲート
  i18n-*.mjs                      翻訳の被覆と形の監査（§10）
  eol.mjs                         ソース検査は**バイト列ではなく内容**を読む（改行はチェックアウトの性質）。
                                  ⚠ 行を**数える**道具はここの `splitLines` を使う——パーサの
                                  LineTerminatorSequence で割り、各行が自分の終端子を持つ
                                  ⚠ **例外は `crlfBytes` 1 つ**——「読み手に何バイト渡るか」だけは
                                  復帰文字が主題そのものなので、正規化せず最悪値を数える（#R718）
  code-only.mjs                   ソース検査は**散文ではなくコード**を読む**唯一の**器具。既定は行／ブロックの
                                  コメントだけを外し、文字列・テンプレート・正規表現リテラルは1文字も変えない。
                                  写しが訊いていた問いは全部オプション: `lang`（js / css / html / sql）・
                                  `offsets`（同じ長さ＝位置と行番号がそのまま）・`literals:'blank'`（リテラルも空白に）・
                                  `parser:'acorn'`（文法の答え。読めなければ throw）。使い方は `docs/TESTING.md`。
                                  ⚠ **写しを作らない**——`tests/r345-checks ⑩` と下の `comment-stripper` 規則が落とす
  comment-strippers.mjs           **コメント剥がしの写しの台帳**（`npm run check:static` の `comment-stripper` 規則）。
                                  `tests/`・`scripts/` を構文木で読み、名前ではなく**形**（コメントの正規表現を
                                  `.replace` する・開き記号を比べるループ・offset を使う `onComment`・コメント行を
                                  落とす `filter`）で見つけ、`comment-strippers-ledger.json` と両方向に照合する。
                                  `kept` は理由の文つき（正本そのもの・r345 の標本・stalled-fetch の変異体）。`--write` で下げる
  tree-writers.mjs                **検査がチェックアウトを書き換えない**ことの規則（`npm run check:static` の `tree-writer`）。
                                  `tests/` の fs 書き込み呼び出しを構文木で読み、書き先の出どころ（変数はスコープで、
                                  局所ヘルパは返り値と「引数を書く」で追う）が `import.meta`・`__dirname`・`process.cwd()`・
                                  相対リテラル＝チェックアウト、または `scratchTree()` の写し（ハードリンク）なら拒む。
                                  変異検査は `tests/helpers/scratch-tree.mjs` の私有の写しを壊す（`docs/TESTING.md`）
  build-*.mjs                     data/ の生成（実行時には不要）。`build-admin1.mjs` は Natural Earth 10m
                                  admin-1 を 0.01°（≈1.1 km）で間引いて data/admin1-world.json.gz を書く
  run-tests.mjs / test-parallel.mjs / shard-plan.mjs / test-budget.mjs   テストの実行と予算
  gate-universe.mjs               **宣言済みゲートの母集合**（`package.json` の `check:*`）・build を読むかの発見・
                                  実行コマンド・LPT 詰め。`ci-gates.mjs` と `test-parallel.mjs` が**同じ関数を** import する
  checks-shards.mjs               node 回帰テストの shard を**実測秒**（`.github/checks-cost.json`）で詰める。
                                  `test-checks.mjs` の `--test-shard=i/n` がこれに訊く
  checks-timing-reporter.mjs      `node --test` の reporter。ファイルごとの秒を JSON に書く（`--timings`）
  dev-notes.mjs                   **開発記録**: `dev-notes/` の各エントリから `DEV-NOTES.md`（索引）を生成・照合し
                                  （`--write` / `--check`、`check:docs` の `dev-notes` 規則）、旧 1 本ファイルを
                                  エントリごとに分割する（`--split`・再実行可・本文を 1 バイトも変えない）。
                                  「最新の記録」を訊く読み手は全部ここの `latestEntry()` を使う。
  build-stamp.mjs                 **ビルド印**（vite プラグイン）: `index.html` の `__INTMAP_BUILD_STAMP__` を
                                  `<built commit の committer 時刻>Z-<短い sha>` に置き換える。手で上げる印は
                                  上げ忘れられ、古いキャッシュを現行に見せていた。
  app-shell.mjs                   **Service Worker の殻の一覧**を導出して `dist/sw.js` に書き込む（vite.config.js の
                                  `appShell` が copyStatic の後に呼ぶ）。build-report の eager 集合＋dist/index.html と
                                  その manifest が名指すもの＋eager CSS の url()。束ね器の出力は immutable、
                                  それ以外は mutable。印が無い・名指したファイルが無い・トークンが無いならビルドを落とす
  build-app-manifest.mjs          `manifest.webmanifest` と `icons/` を書く（`--check` は再導出して照合し、
                                  index.html の theme-color・apple-mobile-web-app-title も見る）。maskable の縮尺は
                                  マークの最遠点（ΔE00 ≥ 1）を安全域（半径 40 %）に収めるよう導き、`any` と同じ絵に
                                  なるなら 1 ファイルで両方を名乗る
  tiers.mjs                       core / deep の**分割は価格**（`CORE_MAX_S`＝1秒）。件数は書かない（PR のたびに全員が書き換える行になる）。`node scripts/tiers.mjs --sizes` が今の core / deep / 全体を導出する（core は固定部分。PR では差分で追加・変更された spec も core で走る）。
  baseline.mjs                    main の前回結果と突き合わせ、**その失敗が main にも在るか**を言う
  deep-alarm.mjs                  **nightly の deep tier が赤いことを人に届ける**（ci.yml の `deep-alarm` job）。
                                  赤→ Issue を開く／**本文を今夜の失敗テスト名で書き直す**（shard の
                                  `junit.xml` から採る）、緑→ 閉じる。**1本を書き直す**——毎晩コメントを
                                  足すのは同じ沈黙を大きな字で書くだけ。⚠ `cancelled` は合格ではない。
                                  ⚠ 実測: 2026-08-08〜08-21 の nightly は**14回連続で赤**、集約ジョブは
                                  毎回正直に報告していた——誰も見ていなかっただけ（#R304）。
  deep-history.mjs                **nightly の deep tier を晩の並びとして読む**。各 deep shard の job log 末尾の
                                  Playwright の要約（failed / flaky）を、report の保存期間（action.yml から読む）
                                  の晩数ぶん読み、テストを**ファイル › 題名**で束ねて「連続で赤（退行の疑い）」
                                  「続けて赤だったが最新は通過」「散発（揺らぎ）の台帳」に分ける。読めなかった晩
                                  （中断・log 無し・スイートの外で落ちた shard）は緑と数えず、連続も切らない。
                                  終わった run は `<原本>/.intmap/deep-history.json` に保存。`worktree.mjs status`
                                  が子プロセスとして期限つきで呼ぶ（取得 6 秒・子は 9 秒で打ち切り。読み切れ
                                  なかった晩は「未読」と述べ、次のセッションはキャッシュから続ける）。
                                  退行には**範囲**（最後に通った晩と赤の初日の commit）を持たせる。`--include-run`
                                  で実行中の nightly（その晩自身）も最新の晩として読む。
  spec-reach.mjs                  **各ブラウザ spec が何を守っているか（reach）を発見する**。spec が綴るパス・import・
                                  `window.IntMapX`（を**代入する**ファイル）・設計上の識別子（`lyr-radar` など、
                                  `TOKEN_DF`＝3 ファイル以下にしか現れないもの）から求める。静的な答えなので
                                  **順位づけだけに使い、tier には一切効かない**。`--changed` は手元の差分から
                                  push 前に走らせる deep spec を出す
  nightly-blame.mjs               **nightly の赤を、それを起こした変更へ渡す**。退行ごとに main の commit の範囲と、
                                  spec の reach に触れた変更（＝容疑）を証拠つきで並べる。`--markdown` は
                                  `deep-alarm.mjs --append` が Issue に足す節、`--dispatch` は退行と範囲ごとに 1 回
                                  だけ `nightly-bisect.yml` を起動する（run 名が鍵）。`worktree.mjs status` が 1 行で出す。
                                  読めなかった晩は理由ごとに数え、1 晩も読めなかった窓は「赤なし」ではなく「判定していない」と書く
  nightly-bisect.mjs              **どの merge が壊したかを測って決める**。範囲の各 commit（と通った晩＝対照）で
                                  その 1 テストを単独で 3 回走らせ、境目を判定する（culprit / narrowed /
                                  passes-alone / control-not-clean / flaky-at-bad / unmeasured）。判定は nightly の
                                  Issue と、名指した PR にコメントする
  atlas-eval.mjs                  **本番の Atlas を毎晩評価する**（`.github/workflows/atlas-eval.yml`）。Playwright で
                                  問題集の各問を `IntMapConsole.run()` に送り、既存の観測口（`lastTurn()`・
                                  `lastPlan()`・`snapshot()`・包んだ `makeExecute`）から記録を集めて照合する。
                                  `--dry-run` は送らず、未ログインを「測れない」と報告する。`--alarm` が Issue 1 本を
                                  開く／書き直す／閉じる。正本は docs/TESTING.md「Atlas evaluation」
  atlas-eval/questions.json       その問題集。**記録された問いと、その回が実際に判定に使った基準だけ**。記録に無い
                                  基準は `unset` に理由つきで空ける。`mapState`（地図の期待状態）は別の軸で、
                                  問いの文言そのものが地図に求めること（年・行政区分・経路）だけを書く
  atlas-eval/judge.mjs            判定（純粋）。`CUT_STOPS`・`turnBudgetMs`・`callKey` は製品から受け取り、写さない。
                                  答えの正誤（grade.mjs）・返答の言語・独立採点の結果・地図の状態（map-state.mjs、
                                  別の軸）も判定し、種類別・言語別・能力別に集計する
  atlas-eval/answer-key.json      **検証済みの答えを持つ問題集**（日英・距離／所要時間／人口／日付／面積／標高／
                                  長さ／数／名前／形）。各行に答え・許容誤差か範囲・確かめた出典の URL。地図に何かを
                                  求める問いには `mapState`（視野に入る地点と座標の出典・描くもの）。物そのものが
                                  面・線の問いは `atlas.shapes.<種類>:<出どころ>` で実形状を求め、どの典拠にも形が
                                  無いものは「描けないと言う」（`declines`）と代用の線を描かないことを正解にする
  atlas-eval/map-state.mjs        **地図の採点**（採点は純粋）。最終の地図のスナップショットを `mapState` と照らし
                                  一致／不一致／観測できず。語彙（層 ID・節・描画の欄・地物の種類・歴史の単位）は
                                  製品と scripts/hist-fidelity.mjs から発見し、無いものを書いた鍵を赤にする。
                                  形の語彙は js/atlas-shape-resolve.js の SHAPE_KINDS × SHAPE_BASES
  atlas-eval/grade.mjs            答えの採点（純粋）。返答が述べた量・日付・名前・「形が無い」という断りを読み、正しい／誤り／述べていない。
                                  独立採点（ai-proxy `atlas_grade`）への依頼文と、その結果の厳密な読み戻し
  atlas-eval/replay.mjs           **モデル無しの再生**。カセット（台本＝モデルの各手、世界＝ディスパッチの結果）を
                                  現在の `runTurn`・道具の面・スキーマ・レジストリに流し、録画との乖離を述べる。
                                  find_capability の答えは**順位だけ**を録る（compactFind）——説明文は宣言から再導出し、
                                  意味検索の答えは各能力の宣言の版（declVersion）で変化を `notes` に述べる
  atlas-eval/lab.mjs              全カセットの再生と判定（毎 PR・`--replay`）、夜ごとの報告の時系列（`history`）
  atlas-eval/reach.mjs            **到達**——解答つきの問いの言葉そのものを find_capability と同じ語彙検索に渡し、答えに要る能力の
                                  順位（出ないか）を測る。`--offline`（セッション不要の半分＝再生＋到達）が毎晩使う
  atlas-eval/scripted-cassettes.mjs  手で書いたカセットの台本（記録された欠陥の再構成と代表ターン）。`--write` で再録
  atlas-eval/cassettes/*.json     カセット。手書き（scripted）と本番の録画（recorded・`--record`）
  backup-db.sh / restore-test.sh  DB のバックアップと隔離復元
  supabase-deploy.mjs             `supabase-deploy.yml` の中身。**最後に成功した配備からの**差分で出す関数（起点の読み方は docs/RELEASE.md）（名簿は config.toml の
                                  `[functions.*]`・`_shared/` か config.toml なら全関数）と足された migration を決める。
                                  ⚠ `db push` は `--dry-run` が流すものが**足したものと完全に一致するときだけ**
                                  （足したのに流れないものは本番の履歴に記録済みなら適用済み）
                                  （本番の履歴は baseline を記録していない）。`--link` は link だけ（ドリフト検査の前段）
  ci-require-secrets.sh           workflow の関門。名指した secret が空なら `::error::` で名前を述べて exit 1
                                  ——「secret が無いので緑で skip」を作らない（全 workflow を r822 の検査が実行して測る）
  ci-incident-issue.cjs           定期 job の Issue を 1 本だけ持つ（赤で開く・赤の間は本文を書き直す・緑で閉じる）。
                                  db-backup.yml と supabase-deploy.yml が github-script から require する
tests/
  smoke.spec.js                   hermetic なスモーク
  internal-qa.spec.js             内部 QA（IntMapAtlasQA / IntMapRegionResolverTest / IntMapUIAudit）
  prod-smoke.spec.js              実 URL に対するスモーク（PROD_URL）
  security.spec.js                実ブラウザでの無害化確認
  helpers/network.js              hermetic なルーティングと console の分類
  helpers/field-speed-page.mjs    本物の `js/usage-counts.js` を偽のページで 1 回起動し、起動画面が上がった後に送られる行を出す
                                  （起動画面の判定は 1 ページ 1 回の promise なので、1 プロセス＝1 ページ）
  helpers/colour-difference.js    **2色がどれくらい違って見えるか**（sRGB→CIELAB＋CIEDE2000）。
                                  #R487 まで prod-smoke は「見分けられるか」を **sRGB のユークリッド距離**で
                                  訊いていたが、その距離は見え方を順序づけない（出荷中の風の表で実測、
                                  順序が逆になる対がある）。閾値は表からではなく**観測者から**採る
                                  ——ΔE00 は 1.0 が JND、2 以上が一目で分かる帯
  helpers/load-wx-source.mjs      `fetchWithinFor(fetch)`＝本物の `js/fetch-deadline.js` を stub の fetch のスコープで評価した
                                  readers に `clockFor` を足した組（app-body と同じ組み方）。`loadWxSource(fetch)`＝出荷中の `js/wx-source.js` を同じ時計で評価する
  helpers/ast.mjs                 検査がソースを**構文木で**読むときの設定を 1 か所に: `parseSource`（acorn・最新構文・
                                  locations・module で読めなければ classic script・読めなければ throw）と `walkSource`
  helpers/fn-cors.js              Edge Function の CORS 契約を**リポジトリから**読む（node 検査と
                                  prod-smoke の両方が使う）。⚠ 読むのは `codeOnly()` を通した
                                  コードだけ——コメントの中の `corsFor()` は契約ではない
  *.test.mjs                      Node の回帰検査。番号で呼んでいた頃は `r<n>-…`、以降は主題名 `<slug>-checks`（本数は
                                  毎回の作業で増えるので書かない——`ls tests/*.test.mjs`）
  *.spec.js                       ブラウザ回帰（同じ理由で本数は書かない）
.github/workflows/               （全件。docs/FILES.md の `ledger` 規則が実体と照合する）
  ci.yml                          PR ＋ push main ＋ 手動。1 run 1 回のビルド・静的検査＋hermetic ブラウザ試験。main の run が緑ならその dist/ を本番公開（§15.4）
  deploy.yml                      本番の手動再公開（Run workflow のみ・自前でビルド。自動の公開は ci.yml。§15.4）
  rollback.yml                    手動ロールバック（履歴に実在する ref のみ）
  db.yml                          DB 検査（本番非接続）。PR では常に走り、supabase/** に変更が無ければ軽く緑で終える
  db-backup.yml                   毎日の暗号化 pg_dump。Secret 2本が無ければ run は赤＋Issue（どれが無いかを述べる）
  supabase-deploy.yml             main の push で変わった Edge Function と足された migration を配備／nightly のドリフト検査
  security.yml                    CodeQL ほかセキュリティ検査
  uptime.yml                      6時間ごとの死活監視＋Issue の自動起票／自動クローズ
  admin-site.yml                  運営コンソールを**別の origin** に公開する再利用 workflow（intmap-admin の Pages が 30 分ごとに呼ぶ。
                                  アプリの本番が出している commit から scripts/admin-site.mjs で組む。docs/RELEASE.md）
  atlas-eval.yml                  本番の有料自動評価（開発者判断で凍結中）。稼働時は記録した問いを送り、回答を独立採点する。
  atlas-compute-container.yml     Atlas の計算イメージをビルドし、実際の隔離環境と HTTP 経路を検査する。
  developer-build.yml             指定した版から開発用ビルドを実行し、検査済みの成果物と版・ダイジェストを返す。
  atlas-offline.yml               セッション無しで保存応答の再生と語彙検索を測り、コミット・入力版・未計測理由を記録する。
  tle-refresh.yml                 衛星軌道要素スナップショットの定期更新（PR → 検査 → merge のあと deploy.yml を起動する——GITHUB_TOKEN の push は他の workflow を起こさない）。同じ PR に、期限の来た他の束も載せる（`scripts/data-refresh.mjs`・宣言 `autoRefresh`）
  merge-train.yml                 main への push の commit に `Merge-Train-Includes:` があれば、列車が運んだ PR のうち head が同じものを閉じる（`scripts/merge-train.mjs --close`）
  upstream-liveness.yml           毎晩、ブラウザが要求する上流ホストと選挙のビルドが読む上流の代表 probe を訊く（`scripts/upstream-liveness.mjs`）。赤は up→2 晩続けて down の晩だけ。結果は artifact と job summary
  mobile-smoothness.yml           手動起動（workflow_dispatch）。build → 第三者の応答を live で記録 → 再生して携帯の指の 3 相を測る（mobile-trace --cpu 4・既定 5 rep）。GPU 無し＝SwiftShader と記録に書く。中央値・min/max・判定を job summary、台帳（interactionRunner）を artifact に。リポジトリには書かない
  aviation-sweep.yml              世界の航空機スナップショット（Supabase Storage）を定期的に進める。リポジトリには書かない
  companies-refresh.yml           毎週、企業アトラスを 1 バッチ組み直す（osmPending が先・次に古いプロフィール。`scripts/companies/refresh-plan.mjs`）。bot の PR を `land-bot-pr` で着地
  elections-refresh.yml           毎週、国政選挙の記録が世界に遅れていないか訊き（`build-elections.mjs --watch`）、取り込めるパックだけ組み直す。bot の PR を `land-bot-pr` で着地
  nightly-bisect.yml              連続で赤のテスト 1 本を、範囲の各 commit で単独に走らせて壊した merge を測る（手動 or nightly の `deep-alarm` が起動・`scripts/nightly-bisect.mjs`）。その commit 自身の木・build・データで測る
.github/actions/
  browser-tier/                   ブラウザ試験の 1 台分（依存・Playwright・計画・build 成果物の受け取り・実行・報告）。ci.yml の browser／browser-deep が使う
  land-bot-pr/                    github-actions[bot] の PR を着地させる（自分が起こした run の承認・検査の待機・取消と赤の区別・merge・deploy.yml の起動）。tle-refresh.yml・companies-refresh.yml・elections-refresh.yml が使う
  data-assets/                    git の外にあるデータ集合を置く（`data-assets.json` の hash を key にしたキャッシュ ＋
                                  `scripts/data-assets.mjs pull`）。データを読むジョブがビルドと検査の前に使う
```

---

## 3.13 index.html の分割方式 — **今後の分割はこの手順に従うこと**

`index.html` は「マークアップ＋ブート」だけの状態にしてある。**新しい機能を `js/app-body.js` に足さない。**
新しい主題は新しいファイルにし、以下の規約を満たすこと。

### 手順

1. **切り出す単位は「継ぎ目」で選ぶ。** 大きい塊ではなく、外から見た依存が細い所で切る。
2. **ブロック全文をそのままファクトリで包み、export する**：`export function x(HOST){ … }`（使う側が名前で
   import して `x(IM_HOST)` と呼ぶ）、あるいは持ち主が値を持つなら `export const X=(function(){ … })()`。
   ⚠ **`window` に載せて読み返さない**——依存は import の辺にする（`docs/architecture/03-files.md`
   「ファイル同士の結び方」。`window.IntMapModules` という登録簿はもう無く、`npm run check:static` が拒む）。
3. **可変値はホスト・インターフェース `IM_HOST` 経由で読む。** クロージャ内で**再代入される**値
   （`currentLang` / `currentUser` / `currentProj` / `currentMapType` / `terrainOn` …）を値渡しすると
   古い値に固定される。`HOST.lang` のように毎回読む。
4. **不変値はファクトリ先頭で元の名前に束縛し直す**：`const imToast=HOST.imToast, …;`。
   本体は1文字も変えずに済む。
5. **`map` だけは第1引数**（boot 時に1回だけ代入され、全モジュール本体が裸の `map` を使うため）。
6. **パラメータ名は `HOST`**（`H` は既存の1文字識別子と衝突する）。
7. **書き込みが必要な値は RW メンバー**にする：`get x(){return x;}, set x(v){x=v;}` の1行ペア。
   変数の実体は元の場所に残る＝**単一の真実の源**。
8. **巻き上げが要る関数はシムを置く。** 元が巻き上げ関数宣言だったものは、`index.html` 側に
   `function f(){ return _IM_X.f.apply(this,arguments); }` を置く（`_IM_X` はファクトリが返した物。レシーバも引数もそのまま透過）。
9. **変数はエクスポートできない**（シムは関数にしか作れない）。

### `IM_HOST` の規約

- **メンバーは全て getter。** ⑴ **LIVE**：手順3の可変値が常に現在値になる。
  ⑵ **LAZY**：getter の本体は読まれるまで評価されないので、まだ定義されていない関数を掴まない。
- **RW メンバーは明示的に一覧を固定**する（`tests/atlas-console-kernel-checks.test.mjs` (#R165)）。増やすときはその一覧も直す。

### 「いつ取りに行くか」という第2の軸

置き場所とは別に、**起動時に読むか、押されてから取りに行くか**を決める。`js/lazy-modules.js` の
`window.IntMapLazy` が遅延モジュールを持つ（フライトシム／Playground／地震／津波／地形と水／
見通し線／ストリートビュー／夜空／Atlas カーネル／ドローン計画／放射性物質拡散・日照・人口・鉄道到達圏ほか。
一覧の正本は `LAZY_REGISTRY`）。Atlas カーネルの中でも、各能力の `run` は別チャンク（`atlas-cap-runs`）で、
初めて能力が実行されるときに取る（`js/atlas-caps.js` の `makeCapRunDoor`）。

- ファクトリを呼んだ瞬間に**共有 UI を作らない**こと（レイヤー行やタブは、押される前に現れてはならない）。
- **入口が数えられること。** 右クリックメニュー・タブ・設定のボタン・Atlas の dispatch のどれから来ても
  同じ1つの入口に集まるようにする。出口（✕ / `close()`）も1つにする。
- 遅延モジュールは**開き終わったことを知らせる**。`OS.exec` が返す到着の Promise に繋ぐ——
  「終わった時刻を推定する」タイマーを書かない。

### 分割を守る検査

- `scripts/check-split-scope.mjs` … acorn で、手順3・7・9の不変条件を検査する。
- `scripts/static-checks.mjs` … 未読込のモジュール／`window.IntMapModules` の復活／移設元の残骸を検査する。呼ばれていないファクトリは「読み手の無い export」として `scripts/export-readers.mjs` が拒む。
- `tests/shell-app-body-modules-checks.test.mjs` (#R162) / `tests/news-module-split-checks.test.mjs` (#R163) / `tests/atlas-console-kernel-checks.test.mjs` (#R165) …
  ホストメンバーと RW 一覧を固定する。
- `tests/app-source.mjs` … 文字列一致の回帰テスト群が `index.html` だけでなく `css/` ＋ `js/` も読む。
- `tests/r163.spec.js` … **実ブラウザで実際に動かす**。静的検査だけでは束縛の誤りを捕まえられない。

---
