---
title: キーボードで届かない操作と名前の無い操作部品を全部直し、「増えなければ緑」の台帳を 0 件の門に替えた
date: 2026-12-03
newsen: Every control can now be reached from the keyboard and is named for screen readers, including attached images and files in Atlas and the research result rows.
newsjp: すべての操作部品がキーボードで操作でき、画面読み上げで名前が読まれるようになりました（Atlas の添付画像・ファイル、調査結果の行を含む）。
---

〈依頼〉利用者に見える欠陥を「増えなければ緑」で免責している台帳をなくし、欠陥そのものを直す。

## 0. 測った
- `scripts/keyboard-reach.mjs`: 5 件（台帳 `tests/keyboard-reach-baseline.json`）。
- `scripts/control-names.mjs`: 53 件（台帳 `tests/control-names-baseline.json`）。

## 1. キーボード（5 → 0）
- 本物の欠陥 3 種: Atlas の添付画像（送る前のサムネと送った後の画像）、添付ファイルのチップ、調査結果の行（地図へ飛べる行）が Tab で辿れず Enter で開けなかった。`role="button" tabindex="0"`（画像には「Open image / 画像を開く」）を付け、`js/dialog.js` の委譲された Enter/Space で押せるようにした。画像は `.atl-open-img` という class で押し先を名指す（それまでは子孫セレクタ `img` で、計器が markup を引けなかった）。
- 書き方を直したもの 2 件: 画像ビューアの背景クリック（キーボードの手段は Escape と ×）を「背景そのものが押された時だけ」と書き、図形一覧の行は押し先の `[data-act]`（ボタン・role=button の名前・入力）から行を引く形にした。挙動は同じ。
- 計器の読み落とし: 条件付きで書かれた属性（`(mi>=0?' tabindex="0"':'')`）の `>=` でタグが切れていた。`>=` / `<=` を読み通し、`>` の直後が `=` ならタグの終わりとしない。

## 2. 名前（53 → 0）
各部品が何をするかを読んで en + jp の名前を付けた（レイヤーのスイッチ・不透明度、核種・放出量、期間の開始/終了、国境変更の前/次、ニュースの言語・国・情報源など）。index.html の新しいキーは `ttlBorderPrev` / `ttlBorderNext`。

## 3. 門
台帳ファイルを 2 本とも消し、`check:static` の `keyboard-reach` / `control-names` 規則は「1 件でもあれば行番号つきで赤」になった。`--update` は無い。`.gitattributes` の tighten 行も消した。検査は `tests/a11y-shared-dialog-checks.test.mjs`・`tests/map-a11y-structure-checks.test.mjs`。

## 4. i18n の床
aria-label に足した 5 引数の `L(…)` の分だけ de/es/ru の行が増えたので `i18n-audit --update-floor` で床を上げた（下がる方向ではない）。
