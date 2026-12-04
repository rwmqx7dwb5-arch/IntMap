---
title: HTML に出す前に判定されていなかった値 370 件を 8 件まで直した（上流の文字列の無エスケープを多数修正・計器は偽陽性を辿れるように）
date: 2026-12-03
newsen: Names and labels that come from outside sources (volcano and camera names, ecoregions, flags, community posts, shared links and more) are now always shown as text, never interpreted as page markup.
newsjp: 外部の出典から来る名前やラベル（火山・カメラの名前、生態域、国旗、掲示板の投稿、共有リンクなど）は、常に文字として表示され、ページの構造として解釈されることがなくなりました。
---

〈依頼〉利用者に見える欠陥を「増えなければ緑」で免責している台帳をなくし、欠陥そのものを直す。

## 0. 測った
`scripts/output-taint.mjs`: HTML の sink（innerHTML / outerHTML / insertAdjacentHTML / setHTML と、それに書き込む関数）に届く値のうち、markup を運べないと示せない葉が 74 ファイルに 370 件（台帳 `tests/output-taint-baseline.json`）。

## 1. 計器の側（偽陽性を辿れるように。偽陰性は作らない）
- ES の import・`window.X` の窓口・別名を書き手のファイルまで辿る。局所の表（分割代入・for-of・`Object.keys/values/entries`・ITER の要素）の値を追い、後から書き込まれる表は拒む。Date と `Intl.*Format` の書式は安全。370 → 278。
- 自分の名前を同じ名前で配り直すだけのファイルを「その名前の定義」と数えない（`esc` が全体で毒されていた）。
- **検証された文書の store**: `IntMapPageI18N.define(code, doc)` のように、引数だけを書き込まれる局所の store から読まれる値は、**全ファイルの全呼び出しがリテラルだけで doc を渡していることを計器が確かめたとき**だけ IntMap が書いた markup として安全とする（1 つでも識別子・呼び出し・式入りテンプレートが混じれば判定されない）。ページ文書（`js/locales/pages.*.js`）の 18 件。
- sink の代理関数（引数をそのまま sink に書く関数）の本体の引数は、全呼び出しが判定されることを確かめたときだけ数えない（呼び出し側で数えているので二重計上だった）。

## 2. コードの側
本物の欠陥（上流・記録・利用者入力の文字列が無エスケープで HTML に入っていた）: 国旗の alt（`imFlagHTML`）、生態域の名前、火山のポップアップ、カメラ名と YouTube ID、地震の識別子、企業の説明（DB）・仕様・画像 URL、衛星画像の帰属表示と API キー欄、貿易の色、地図の注記と滑走路数、Pleiades の ID（URL）、掲示板の投稿・コメントの ID とカテゴリ色、利用者が打ったフィルタ値、共有リンク、凡例の色、シミュレータの国名、天気の出典、立体の色と ID、人口面積の出典、Atlas の更新のエスケープ関数の既定値が恒等関数だったこと、など。
数値は `Number()` 等で数値であることを式で示し、意図して markup を返すもの（markdown・グラフ・取り消しの注記・記事バー・経路の詳細・ツールのアイコン）は作る側が `IntMapSafe.markup` / `trusted` の markup オブジェクトを返し、使う側がタグ付きテンプレートで受ける形にした。表示は変えていない（例外: 企業ダッシュボードの title / body に admin が markup を書いていた場合、文字として表示される）。

## 3. 残り 8 件と門
- main に入った Atlas の回答の復元（js/atlas-reply-recovery.js の template.innerHTML。構造化回答・操作行・ビュー・ボードの html）1 件——この PR の作業中に main で増えた。下と同じ種類。
- Atlas の能力の結果 `R(ok, html)` の html（atlas-console の bubble・_patchRegions・_paintHeld、atlas-notebook の redraw）4 件、markdown の trusted の場所（atlas-reply）、地図の注記（atlas-verify）、world-packs-rows の `P.open`。Atlas の回答パイプライン全体の型を変える必要があり、続く PR で直す。
- それまで台帳は 8 に下げ、「増えても減っても（下げ忘れても）赤」のまま。0 になったら台帳を消して 0 件の門にする。

## 4. 窓口
`window.IntMapSafe` の読み手が増えた（js/safe-html.js は何も export せず globalThis に出す唯一のエンコーダなので、エスケープを足した各ファイルはそこから読む）。`global-surface --update` で記録した。
