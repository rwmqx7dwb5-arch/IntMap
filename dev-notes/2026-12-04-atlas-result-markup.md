---
title: 世界データの凡例パネルの本文を markup として受け、出力判定で判定できない値を 4 件から 3 件にした（能力の結果の html は次の区切り）
date: 2026-12-04
internal: 表示は変わらない（凡例パネルの本文の組み方と、色・寸法の値の通し方だけが変わる）。出力判定の台帳を 0 にする作業の 1 区切り目
---

〈依頼〉`node scripts/output-taint.mjs` の残り 4 件（`js/atlas-console.js` の `_patchRegions`・`_paintHeld`、
`js/atlas-notebook.js` の `D.redraw`——どれも能力の結果 `R(ok, html)` の html——と `js/world-packs-rows.js` の `P.open`）を
0 にし、台帳を消す。この記録はその 1 区切り目で、`P.open` を片付けた。

## 1. 測ったこと: 能力の結果の html
`R` を全ファイルで 1 つの「sink の代理」に見立てて（計器の中だけで `K.R` / `const R = K.R` / `{ R } = K` を
1 つの global に置き換えて）測ると、`R(ok, html)` の呼び出しで html が判定できない値は **7 件**だった
（`js/geopolitics-atlas.js` 4・`js/atlas-cap-knowledge.js` 1・`js/atlas-cap-notebook.js` 1、`R` 自身の引数 1）。
`R(` の呼び出しは 1,105 か所あるが、ほとんどはこれまでの回で判定できる形になっている。残り 3 件の重さは件数ではなく
**型**にある: 結果の html は全能力で文字列という約束で、`js/atlas-results.js` は受け取った html を `String()` にし、
読む側（`forReader`・`proseSplit`・`plainText`・`seen` の Set・連結）は文字列として扱う。sink をタグで受けるには、
作る側（`R` と、`R` を通らずに `{ html: … }` を作る `js/gis-atlas.js` などの経路）が markup を返し、読む側が
`String()` で読む、の両方が要る。また計器は `R` を名前で辿れない（`env.R`・`rule.R`・`T.R` など同じ名前の
別物が多く、メソッド名の規則が成り立たない）。

## 2. `P.open`（`js/world-packs-rows.js`）
`b.innerHTML = bodyHTML` を `IntMapSafe.markup` で受けるようにし、呼び出し 9 か所（`js/world-packs.js` 6・
`js/ocean-currents.js`・`js/industry-web.js`・`js/outbreaks.js`）は本文を `IntMapSafe.trusted(...)` で渡す。
`trusted` の中身は計器がその場で判定するので、本文の中の判定できない値が初めて表に出た（約 25 件）:
共通の CSS 定数 `BTN`・`ROW`・`SEL`、色（`swatchStyle` の色・`g.col`・`sg.col`・`chip` の色・`rampLegend` の色）、
件数（`drawnCount`・`feedCount`・`tot`）、年、`data-v` の値、斜線の data: URL、`rampLegend` の「no data」。
どれも `esc()` か `Number()` を通した。値に `& < > " '` は無いので出力は 1 バイトも変わらない。
`window.__wpTrade.panel` から外へ出るパネルも、タグで受けるので文字列を渡されたら文字として出る（出口の数に依らない）。
検査: `tests/layer-world-packs-checks.test.mjs` ⑫（markup は markup、文字列は文字、呼び出しは全部 `trusted` で渡す）。

## 窓口の読み（`check:surface`）
`window.IntMapSafe` の読みが 267 → 277（+10）: 凡例パネルの本文を `trusted` で渡す呼び出しとタグの分。
`js/safe-html.js` が global を出すのは設計どおり（静的ページからも読まれる classic script）。`--update` で基準を合わせた。
