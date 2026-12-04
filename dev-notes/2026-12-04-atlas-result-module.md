---
title: Atlas の能力の返り値 R と、その中の文 note / warn を K で手渡さずモジュールから import する（出力判定 0 件への第 1 段）
date: 2026-12-04
---

## 目的
`node scripts/output-taint.mjs` の残り（js/atlas-console.js の `_patchRegions`・`_paintHeld`、js/atlas-notebook.js の `drawViews`）は、どれも能力の結果 `R(ok, html)` の `html` を innerHTML に書く。その `html` を作る約 1,100 か所の呼び出しは `K.R` 経由で、計器はオブジェクト越しの呼び出しを 1 つの関数へ辿れない（scripts/output-taint.mjs「a call through an object handed in (HOST.N, K.N) cannot be resolved」）。そのため、どの呼び出しの `html` も判定されていなかった。

## やったこと（この段）
- js/atlas-legacy-result.js（新規）: `R`・`note`・`warn`・`proseMark` を置く。純粋な関数で、依存は js/icons.js だけ。
- js/atlas-console.js の `R`・`note`・`warn` の定義を消し、import に替えた。`K`（capDeps）の `R`・`note`・`warn` の getter と、makeAtlasControls・makeAtlasMetrics・makeAtlasGloss に渡していた同じ 3 つも消した（受け手はどれも import する）。
- 51 本（js/atlas-cap-*.js 全部、js/atlas-caps.js、js/atlas-controls.js、js/atlas-gloss.js、js/atlas-metrics.js、js/world-flows.js、js/territory-change.js、js/polity-arc.js、js/journey-through-time.js、js/family-history.js、js/geopolitics-atlas.js、js/gis-map-source.js、js/imagery-*.js、js/border-provenance-card.js、js/atlas-hist-urban.js、js/atlas-where-when.js）の `R = K.R`、`{ R } = K`、`K.R(…)`（`note`・`warn` も同じ）を、構文木で機械的に import に置き換えた。HEAD と比べて、宣言を外したことと import を足したこと以外の差が無いことを確かめた。
- `proseMark` は js/atlas-turn-results.js から移した（`proseSplit` は同じ印を読むので、そのまま残す）。
- 挙動は変えていない。`R` はまだ `html` を `IntMapSafe.trusted` で包まない。

## 測ったこと（2026-12-04）
`R` の中で `html` を `trusted` にすると、計器は全部の呼び出しを判定する。
- `note` / `warn` が `K` 経由のままだと 1,251 件（`warn` 707・`note` 360）。前の調べの「7 件」は、`note` / `warn` を判定できる console の中で測った数だった。
- `note` / `warn` を import にすると 783 件。うち 514 件は `L`（`K.L`）。理由は名前の索引に `L` という別物が 2 つあるため（js/atlas-attach.js の `{ L: L }`（文字列の表）、js/night-side.js の `{ key, ms, L }`（画像））。どちらも関数ではないが、索引は名前で引くので `L` の判定が付かない。
- `L` の衝突を除くと 256 件（168 の呼び出し）。js/atlas-cap-sim.js 35、data 28、routing 26、map 24、time 22、research 21、panel 16、layers 16、attach 11 ほか。

## 回帰検査で確認した結果
- オフライン保存の検査は、注入していた R の独自形式に依存していた。実際の能力結果の `exec.offlineMaps.saved` を読み、取得失敗時と成功時の件数を照合する。
- 全レイヤーをオフにする検査は、注入していた note が文をそのまま返すことに依存していた。本物の note を通った文を、Atlas の `plainText` で読み、レイヤーと基本表示の件数を照合する。

- 時刻表の失敗時も実際の能力結果から UTC オフセットの案内を検査する。GIS の地図読取は結果ヘルパーの参照先だけが変わったため、計算版 `map-source-8` を保ち、ソースのハッシュを更新した。

## 依存関係監査
Cesium の間接依存 DOMPurify 3.4.18 が、CI 実行中に監査へ入った [GHSA-hrxw-jjj6-2g2j](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j) に該当した。既存 override の下限を修正版 3.5.0 に上げ、ロックは DOMPurify だけを 3.5.1 に更新した。

## 残っていること
- `L` の判定（名前の衝突をどう解くか）。
- 256 件の個別の直し（外部の文字列は esc、数値は Number、意図した markup は markup の値）。
- 結果を markup のまま sink まで運ぶこと（js/atlas-results.js `make` の `String()`、読み手の `String()`、`toJSON`）。
- 読み手が html を作り直す所（`forReader` の文の切り取り、`linkProse`、`demoteProseLinks`、`RESULTS.render`）。ここで markup を作り直すと、計器はその `trusted(...)` の引数を判定できない。
