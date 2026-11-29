# 公共交通の時刻表プランナー（自前・商用可の時刻表だけ）

> 正本: `js/transit-feeds.js`（どの時刻表をどの条件で使うか）・`scripts/build-transit-timetables.mjs`（GTFS→バンドル）・
> `js/transit-raptor.js`（探索）・`js/transit-planner.js`（ブラウザ側）・`js/transit-gtfs-shapes.js`（共通の形状処理）。
> 検査 `tests/transit-timetable-checks.test.mjs`、`tests/atlas-transit-shapes-checks.test.mjs`。

## なぜ自前か
IntMap は営利である。Transitous（`api.transitous.org`）の利用規約（<https://transitous.org/api/>、2026-11-20 に読んだ）は
「商用利用は許されない」「非商用であること」「`/plan`・`/one-to-all` は 1 日 720 回超なら事前相談」と述べる。
IntMap はどれも満たさないので、**Transitous は既定で使わない**（`TRANSITOUS_FALLBACK = false`・1 行）。代わりに、
**配布元自身が商用可のライセンスで公開している GTFS** を `data/transit-<id>.json` に取り込み、ブラウザで探索する。
内蔵時刻表での探索にはブラウザが取得した配布バンドルを使う。Atlas が公開資料の取得に進む場合は
既存の GIS 取り込み経路を使う。Transitous が書面で許諾すれば、フラグ 1 つで戻せる。

## 何が正確で、何が見積りか
| | |
|---|---|
| 公表時刻表 | 乗り物の区間（停留所・便・時刻。分単位）。窓内の日付ごとの運行日を反映 |
| 公表形状 | `shapeBasis: 'published'`。便が参照する GTFS 形状を、乗車・降車する停留所の位置で切り出す。出典が表すのは計画上の経路 |
| 停車順の概略線 | `shapeBasis: 'stop_sequence'`。公表形状を使えない内蔵時刻表の乗車区間を、停留所の順序で表示 |
| 見積り | 徒歩／自転車の区間（出発地→停留所・停留所間の乗換・停留所→目的地）。**直線距離×迂回係数÷速度**であって道路経路ではない。各区間に `estimated: true` |
| 定期運行 | `basis: 'scheduled'`。結果の既定。**リアルタイムの値は持たず、遅延・運休を主張しない** |
| リアルタイム | バンドルが `realtime` を宣言したときだけ `scheduled+realtime`。いま宣言する feed は無い |
| 窓の外 | 14 日の窓の外の日付は**拒否**（`date-outside-window`）。近い日の「典型日」で答えない |

出発時刻の指定では最早到着、到着期限の指定では目的地から逆向きに探索して期限内の最遅出発を求める。出発地・目的地では、指定した徒歩距離内の乗降停留所を候補にする。停留所間の徒歩乗換は乗車区間どうしをつなぎ、各徒歩区間には位置から求めた距離と推定時間を付ける。乗車可能な交通手段は各乗車区間に適用する。配布用時刻表の生成時と運行日を展開した探索時に、各停留所の着発順が逆転する便を別々に探索する。結果を表示する前に到着時刻、乗車手段、乗降時の徒歩距離を指定条件と照合する。

経由地は指定順に通る停留所の条件になる。乗車中に該当停留所を通る便も選べる。到着期限で
逆向きに探索する場合も、結果の停車順と形状は出発地から目的地への向きで返す。

形状は便の `shape_id` に従い、停留所と形状の距離情報が使える場合はその対応を使う。距離欄が
無い場合は、停車順を保ちながら形状上に停留所を対応づける。対応する乗車区間を確定できる場合だけ
公表形状として扱う。旧バンドルと形状を持たない便は停車順の概略線で表示する。公表形状の表示が
要件の場合、Atlas は `routing.route` に `geometry:"published"` を指定できる。揃わない場合は、
判明した旅程と形状の未達を返す。地図・書き出しの契約は [経路の仕様](architecture/08-ui.md#84-経路-directions)。

## 診断と公開資料の候補

内蔵範囲、指定日の収録期間、結果のない探索、バンドルの読み込み失敗をそれぞれ報告する。`coverage` は
出発地・経由地・目的地ごとに停留所の範囲が重なるフィードを示す。外部カタログの候補には配布元・
取得先・確認済みの利用条件がある場合にその情報が付く。範囲の重なりは候補を探す手がかりで、
目的の便や形状は公開資料を読んで確認する。Atlas は [対象を指定した GIS の取得](GIS-CORE.md#対象を指定して公開地物を取り込む)
で旅程に対応する形状を取り込める。

## 国境
旅程の停留所列を国の輪郭（`window.countryGeo`）で照合する。
国が変わるたびに通過として数え、`data/border-crossings.json`
（OpenStreetMap `barrier=border_control`）から最寄りの検問所と、述べられている開庁時間・通行条件を添える。到達圏は、
時刻表が国境をまたぐなら**線で切らずに**面を延ばし、到達した国の一覧を返す。

## 取り込み済みの feed
一覧は `node scripts/build-transit-timetables.mjs --list`（正本は `js/transit-feeds.js` の `FEED_ROWS`）。**追加の手順**:
① 配布元自身のライセンスページを読む（Transitous や mobilitydatabase の一覧は手がかりであって確認ではない）
② `FEED_ROWS` に 1 行足す——`verified`（読んだページ・条文・日付）、`resolve`（下の 3 種）、`published`（配布元の更新の実測）
③ `js/reference-data.js` の `DATA_SOURCES` に出典行を 1 行足す（`n` は `Timetables — <credit.publisher>, <credit.licence>, <credit.via>`。
ビルダーの `GOVERNANCE` は行から導出されるので手で書かない）④ `--feed <id>` でビルドし、`tests/transit-*` を通す。
商用不可（NC 系）は `licenceAllowsCommercial` が拒む。

`resolve` はビルドのたびに**配布元が今述べているライセンスを読み直し**、登録時と違えば何も書かずに止まる:
`udata`（data.public.lu・data.gouv.fr の dataset API の `license`）／`gtfs-data.jp`（GTFSデータリポジトリの `feed_license`）／
`page`（版の無い API しか無い配布元のページに、登録時の文言がまだ載っているか）。

バンドルは 14 日の窓を持つ。同じ系統・停車順・方向・形状の対応を持つ同じ時刻の行は、日別マスクの和
1 行に畳む。運行日ごとの便 ID、停留所と公表形状の位置対応、形状の座標列は版付きの共有ファイルに分ける。ブラウザは表示する便が参照する補助ファイルを遅延読み込みし、時刻表との版を照合する。経路形状を求めない検索や到達圏では時刻表の本体で計算できる。

## 更新
窓は 14 日なので 3 日周期（`cadence: P3D`・`autoRefresh`）。`.github/workflows/tle-refresh.yml` →
`scripts/data-refresh.mjs` が名簿から拾って bot PR で着地させる。ビルダーは引数なしで全 feed を回す。

## 限界（隠さない）
- 徒歩・自転車は直線推定。道路網での精密な到達は Valhalla の `isochrone`（既存）。
- `frequencies.txt` の便は展開しない（`stats.skipped.frequencyTrips` に件数）。
- ルーターは指定地点を覆う候補をフィードごとに探索する。乗換の範囲は一つのフィード内。
- 世界の時刻表探索の被覆は取り込んだフィードの範囲。日本の都市間では、条件に対応できる場合は既存の新幹線レジストリから公表時刻表に基づく所要時間の概算も返す。
