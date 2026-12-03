---
title: HTML に出す前に判定できなかった値を 8 件から 4 件にした——残る 4 件は能力の結果の html が文字列という約束そのもの
date: 2026-12-04
newsen: Atlas research answers whose sources are cited clause by clause are drawn again instead of failing.
newsjp: 出典が文の一部ごとに結び付いた Atlas の調査回答が、失敗せずに表示されるようになりました。
---

〈依頼〉`node scripts/output-taint.mjs` が挙げる「HTML の sink に届くが markup を運べないと示せない値」の残り 8 件を 0 にし、
台帳（`tests/output-taint-baseline.json`）を「1 件でもあれば赤」の門に替える。**0 には届かなかった**——残る 4 件は下に書く
構造そのもので、台帳は 4 件に下げて残した（消していない）。

## 直した 4 件（作る側が markup オブジェクトを返す／計器が読める形にする）

1. **地図の注記**（`js/atlas-verify.js` `_atlMappingNoteHtml`）: 文字列を組んで呼び出し側で `trusted()` していたのを、
   `IntMapSafe.markup` で組んで markup オブジェクトを返すようにした。訳語の中に `esc()` を埋めていた行（出典が 1 サイトに
   集中しているという注意）は、値を素のまま訳語に入れて訳語ごとタグに置かせる（二重エスケープを作らない）。旧版と
   5 言語 × 4 入力（`& < > " '` を含む地名・出典名）で出力が 1 バイトも違わないことを確かめた。
2. **会話の吹き出し**（`js/atlas-console.js` `bubble`）: `d.innerHTML = html` を `IntMapSafe.markup` で受ける。呼び出し
   13 か所と `js/atlas-reading.js` の到着の吹き出しは markup オブジェクトを渡す（利用者の質問は `esc(q)` をやめ、タグが
   エスケープする）。進行中の印（`js/atlas-progress.js` `stageHtml`）・画像の行・添付の行・地点の見出しもタグで組む。
3. **回答の復元**（`js/atlas-reply-recovery.js`）: グラフは render が返す markup オブジェクトをそのまま、コントロールは
   `controlRows` が返す markup オブジェクト（`js/atlas-ui-render.js`）、理由の行はタグ。構造化回答は
   `renderAnswerSnapshot`→`renderAnswer` を計器が読めるようにした（下の 4）。
4. **回答の Markdown**（`js/atlas-reply.js` `mdMini`）: KaTeX は `renderToString` の文字列ではなく `katex.render` で
   ノードとして組ませ、その直列化を読む（文字列を解釈して入れる経路が無くなる）。`js/atlas-markdown.js` の B プレースホルダ
   行と `start` 属性、`js/atlas-highlight.js` のクラス名、表の `text-align` を esc/Number に通した（どれも値は変わらない）。
   注釈（`js/atlas-annotate.js` `annotateAtlasHTML`）は正規表現の exec ループを `split(/(<[^>]*>)/).map` にした
   （同じタグ／文字列の切り方で、計器が「受け取った文字列の部分だけを返す」と読める）。旧版と 7 つの Markdown 入力
   （リンク・太字・コード・表・数式・注釈・`<script>`）で出力が一致することを確かめた。

## 見つけて直した欠陥: 文の一部に結び付いた引用で回答が描けなかった
`js/atlas-answer-render.js` の `drawCited` は `mdMini` の結果に `.includes` / `.replace` を呼んでいたが、`mdMini` は
markup オブジェクトを返すので、引用が文の一部（clause）に結び付いた回答は `rendered.includes is not a function` で
例外になっていた（実際の `mdMini` と同じく markup を返す描画器で再現）。`String()` で読むように直した。

## 計器（`scripts/output-taint.mjs`）に足した 3 つの読み（偽陽性だけを解く・両方向の検査は `tests/output-taint-gate-checks.test.mjs` ①s〜①u）
- `s.replace(re, fn)` は、s が安全で fn が安全な値か渡された部分（一致・グループ）だけを返すなら安全。fn が別の値
  （レコードの欄）を返す、または s が判定できないなら葉のまま。
- ファイル内で直接呼ばれるだけの関数の引数は、全呼び出しの実引数が安全なら安全（`const put = (h) => { S.push(h); … }`）。
  関数が渡し出されたら（コールバック・export）葉のまま。
- 名前の索引で判定する関数は、出力が依存する引数だけで判定する（`annotate(text, opts)` は `text` だけ）。同名の別定義が
  別の引数を出力するなら和を取る。

## 残る 4 件（台帳 `tests/output-taint-baseline.json` に 4 件で残した）
- `js/atlas-console.js` の `_patchRegions`（回答の 4 領域）と `_paintHeld`（確認待ち・地点待ちの操作）、
  `js/atlas-notebook.js` の `D.redraw`（記録したビューの再描画）: どれも **能力の結果 `R(ok, html)` の html** を書く。
  html は全能力で文字列という約束で、作る側は `R(` の呼び出し 1,105 か所（55 ファイル）、読む側は `forReader`・
  `proseSplit`・`plainText` など文字列として扱う箇所が多数ある。片方だけ markup にすると読む側が壊れ、
  読む側だけタグで受けると文字列の結果が全部エスケープされて見える。約束を変えるのは別の作業の大きさ。
- `js/world-packs-rows.js` の `P.open(bodyHTML)`: 計器で `makePanel` の戻り値の `open` を呼び出し側で判定する読みを
  試算した。呼び出し側（`js/world-packs.js` の 9 か所ほか）の実引数に判定できない値が 25 件出る（`BTN`・`ROW`・`SEL`・
  `legendHTML()` など）うえ、パネルは `window.__wpTrade.panel` として外へ出ていて全経路を数えられない。偽陽性ではない
  ので計器では解かなかった。

## 窓口の読み（`check:surface`）
`window.IntMapSafe` の読みが 258 → 267（+9）。作る側でタグ（`IntMapSafe.markup`）と `trusted` を読むようになった分で、
`js/safe-html.js` は静的ページからも読まれる classic script として global を出すのが設計（ES モジュールは import してから
`globalThis.IntMapSafe` を読む）。`node scripts/global-surface.mjs --update` で基準を合わせた。
