---
title: 地図の回答の下の一覧を「1 場所＝1 枚のカード」に作り直す——識別子で結び、読者の言語の出典ラベルで名付け、図形ごとに切り替える
date: 2026-11-28
pr: 1558
newsen: The list under a map answer is now one card per place — its point, outline and shading together, named in your language from the map's sources, with a switch for each part and one for the whole place.
newsjp: 地図の回答の下の一覧が、場所ごとに 1 枚のカードになりました。地点・形・塗りを 1 枚にまとめ、出典の地名を表示言語で出し、部分ごととカードごとに表示を切り替えられます。
---

〈依頼〉 回答の下の「描いたものの一覧」の作り直し（実例: 中国東北部の朝鮮語——延辺・延吉・長白・ハルビン・瀋陽が番号付きの行・「実際の形 — OpenStreetMap」の行・「塗り分け:」の行に 3 回並び、「Harbi / n」と語の途中で改行され、日本語の質問に英語名）。良い点（番号と色で本文・マーカー・形が結び付く・選択中が青）は残す。個別の質問への対応は足さない。

## 0. 測った（コードと実ブラウザ）

| 症状 | 原因 |
|---|---|
| 同じ場所が 3 回 | `legendHtml`（js/atlas-map-compose.js）1 つが、マーカー・形・塗りを**図形ごと**に 3 つの一覧で出していた |
| 同じ地域を 2 度塗る | `fill:true` の項目は highlight へも委譲され、compose 自身が描いた実形状と同じ多角形が 2 回描かれていた |
| 「Harbi / n」 | `.atl-b { overflow-wrap:anywhere }` が flex の行に継承され、nowrap の出典欄の隣で名前の最小幅が 1 文字まで縮んだ |
| 英語名 | 名前は Atlas が書いた `it.name` のまま。geocoder は Nominatim が返す `osm_type/osm_id`・`namedetails`（`name:ja` …）を捨てていた。さらに `_nomExtent` は `accept-language=jp`（IntMap の綴りで BCP-47 ではない）を送り、既定名が返っていた |
| 識別子が無い | 項目・形・台帳のどれも QID・OSM の要素を持たなかった |

## 1. 直したこと

- **識別子と名前を保つ**: `geocode`・`_nomExtent` が `ref`（N/W/R＋id）・`qid`（`extratags.wikidata`）・`names`（`name`・`name:xx`）を返す。`_nomExtent` は `IntMapLang.htmlTag` で `ja` を送る。`resolveShape` は各段が持つ識別（OSM・Wikidata・行政区分の stableId・国コード）を返す。会話の台帳は `ref`・`qid`・`names` を持ち越す（欠けを埋めるだけで消さない）。
- **1 場所＝1 枚**（新 `js/atlas-entity-cards.js`・純関数）: 地点・形・塗りは同じ項目なので 1 枚。項目どうしは識別子が一致したときだけ 1 枚（綴りでは結ばない——同名の 2 か所は 2 枚）。
- **名前**: 出典ラベルの読者の言語（`name:<BCP-47>`）→ 出典の名前 → Atlas の語。国の項目は国境データ（Natural Earth の `NAME_XX`）を同じ形で読む。地図上のマーカーの名前もカードと同じ。**日付つきの地図では現代の記録で名付けない**（実測: 1900 年の「Qing」が国の記録から「中華人民共和国」と名付けられた——日付つきでは名前のラベルを使わない）。
- **カード**: 番号と色のバッジ｜名前（1 行目）と役割（2 行目、名前の長さに依らず同じ位置）｜図形のチップ（地点・形・塗り。それぞれが切り替え）｜カードの切り替え（返答内のスイッチと同じ見た目）。選択中の青は維持。「塗り分け:」と形の行は廃止（色はその場所の色なので別の凡例は要らない）。名前は `word-break:keep-all; overflow-wrap:break-word`。
- **切り替えは描き手の状態に持つ**: compose は `styleOv.hidden` の図形を再描画から外す。highlight は国（`_hlHidden`）と多角形（`p.hidden`）を外す（スタイル変更時の再表示もそれを守る）。Objects パネルからも同じ扉で切れる。
- **塗りは 1 回**: 形をこの層が描いた項目はその形を塗り、委譲しない。委譲した塗りは highlight の状態差（`poly:`／`hl:` の id）を受領証として持つ。
- 1 本目（#1497）の本番検証で見つけた 2 点も直した: ① Isolate を切ったとき「全体表示に戻る」と移動範囲の柵が残った → 隠している間は外し、表示で戻す。② Isolate の回答が「描きましたが見えていません: nothing was painted」と言った → 描画の目撃（js/render-witness.js）が塗りの**頂点**（＝境界）だけを見ており、境界の上に国境線が描かれるので変化を見られなかった。この回の作業中に main が目撃を画面全体の比較に作り直した（同じ欠陥はそれで消える）ので、こちらの内側の標本化は取り下げ、実ページの検査（Isolate の回答が「見えていません」と言わない）だけを残した。

## 2. 見栄えの確認（実ブラウザ・実ネットワーク）

点だけ／面だけ／点と面の混在（同じハルビンを点と面で 2 回）／歴史の政体（1900 年）／統計の塗り分け（国）を、jp と en・パネル表示と浮遊表示で撮った。混在の 6 項目は 5 枚（ハルビンが 1 枚に）。jp は ハルビン市・瀋陽市・延吉市・延辺朝鮮族自治州・長白朝鮮族自治県・インド・アメリカ合衆国。浮遊表示のスイッチがつまみだけに見えるのは浮遊表示の既存の見た目（「地図に表示中」の行も同じ）。

## 3. 検査

- `tests/atlas-entity-cards-checks.test.mjs`: 識別子だけで結ぶ・名前の順序・カードの構造・再列挙が無い・塗りは 1 回・日付つきでは現代の記録で名付けない。
- `tests/board-compose.spec.js` に実ページの 3 件（同じ起動を共有）: 1 場所 1 枚と国のカード名「インド」・カードとチップの切り替えを地図から読み戻す／狭いパネルで語の途中で折れない・説明は名前の下／Isolate の回答が「見えていません」と言わない。
- 全体の時間の天井は実測の +6 s（5,271 → 5,277。1 本目と同じ利用者の判断）。
- 形式上の削除: 「塗り分け:」の行の文言（`L('Shaded','塗り分け','Eingefärbt','Заливка','Sombreado')`）は、その行ごと役目を終えた（各カードの「塗り」チップが引き継ぐ）。i18n の床を言語ごとに 1 行ずつ下げた（`node scripts/i18n-audit.mjs --update-floor`）。届かなかったクリック先が 1 つ減ったので keyboard-reach の台帳も下げた。
- `check:perf`: `atlas-console` の非同期チャンクが +9.5 kB（カードの描画・切り替え・識別子の受け渡し）。機能そのものなので、その行だけ天井を上げた（`node scripts/perf-budget.mjs --update`）。

## 4. main との合流（作業の中断中に 40 本進んだ）

- compose・geo-resolve・shape-resolve・console・map-tools・render-witness が大きく作り直されていた。main の版を取り、こちらの追加を載せ直した（中身の衝突は無かった）。
- main の  は  と （国・親・種類）を返すようになっていた。こちらの （Wikidata・ラベル・）はそれと別の欄で並べた。形は main の  の横に識別を足した。highlight の多角形は main の局所の tagger（）を使う。
- 全体の時間の天井は main の 5,287 にこちらの +6 を重ねて 5,293。
