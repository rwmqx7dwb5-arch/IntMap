---
title: 歴史地図で「描かない方へ逃げる」を規則と門で塞ぐ（check:histnotdrawn・既存 1,529 件は期限付きの貸し）
date: 2026-12-03
pr: 1613
internal: 開発の規則と門だけで、出荷するデータと画面は変わらない
---

〈依頼〉歴史地図を全世界・全時代で埋める地域セッションが、放っておくと描かない方へ逃げる。規則（historical-verification.md §0）は「不明で逃げない」と書いていたが、具体的な禁止と門は「述べられていないことを描かない」側にしか無かった。

## 0. 実測された逃げ（2026-12-02〜03）

- サハラ以南アフリカ: マダガスカルの 1937 年の郡の形（Müller-Crepon）が手元にあるのに、2004 年の 22 地域という部品に合わないとして、植民地期を空のままにしようとした。
- 南アジア・オセアニア: Wikipedia の教区一覧が不完全だとして、ヴィクトリアの郡を「後の PR」に回そうとした。

- 精度: 既存の粗い線（間引いた Natural Earth・手描き資料の国境）は通してきたのに、被覆を増やす時だけ「精度は妥協しない」を盾に描かなかった（利用者が二重基準として激怒）。
- 被覆の計器が穴を「観測であって目標ではない」と記録して終わっていた（`hist-fidelity.mjs` の側は別の作業で直している）。

どれも規則の言葉では禁じられていたが、記録の形（`unresolved` の `why` と `checked` が自由文）が理由を区別せず、門は「`checked` が空でない」しか見ていなかった。

## 1. 直したもの

- `.agents/rules/history-coverage.md`（新設。`historical-verification.md` の反対側を独立させた——1 ファイル 6,144 バイトの天井のため。§1 被覆は目標・§2 旧 §0b の対称の原則をそのまま移設・§3 描かない側へ逃げない）§3: 描かない理由として認めないもの（部品に合わない・一覧が不完全・ライセンス不明・上流に日付が無い・後の PR で・精度が足りない）と、代わりにすること。精度は「最良の形で描き概略と示す」、精度の基準は既存の線にも対称に当てる（線の精度は `check:histlineprecision` で追う）。描かないのは事実として誤る場合だけ。「未解決」は調べた典拠を全部挙げたうえで、どれにも無いときだけ。
- `scripts/hist-not-drawn.mjs`（`npm run check:histnotdrawn`）: `scripts/hist*` を発見して歩き、手書きの記録の描かない欄（`unresolved`・`stillUnresolved`・`notDrawn`・`withheld`・`deferred`・`pending`・`skip`・`skipped`）を深さを問わず全件読む。1 件ごとに `reason`（認める 3 コード）と根拠（`unstated-in-every-source` は `{source, url, lacks}` を異なる URL で 2 典拠以上）を要求し、認めない理由をコードでも文でも述べていれば赤。生成物（スクリプトが `writeFileSync` するファイル）は二重に数えないよう除く。
- `scripts/hist-not-drawn-loans.json`: 規則より前の記録をファイルと欄ごとの件数で貸す。期限 2026-12-17（2 週間）。期限を過ぎる・件数を超えると赤。延長では通さない。
- `.agents/skills/intmap-round/` §7b: 報告の前に描かなかったものを `--list` で並べ、1 件ずつ確かめる段。

## 1b. 規則へ移した利用者の決定（メモリにしか無かったもの・`AGENTS.md` §0 の 5）

- 被覆は目標（historical-verification.md §0）。
- 描かない理由として認めないもの（history-coverage.md §3。精度不足を含む・空白より概略）。
- 精度の基準は対称に（history-coverage.md §3）。
- 原則から答えが出る問いは訊かない・子セッションの問いも調整役が決める（`AGENTS.md` §8 と §5 の確認条件）。

## 2. 門を入れる前の洗い出し（2026-12-03・全件が新しい要件を満たさない）

1,529 件・131 ファイル欄。調書 `scripts/histrecon/dossiers/*.json` の `unresolved` が 125 ファイル 1,094 件（多い順に RUE 127・BRI 78・IND 64・MDA 63・CHN 42・TCD 35・BFA 33・FRA 28・EGY 27）。調書の外: `histclio/review.json` `ground.pending` 272・`histcourse/courses.json` `notDrawn` 100・`meiji-prefectures.json` 26・`meiji-resolutions.json` `stillUnresolved` 26・`fuken1891-changes.json` 8・`meiji-v2-ops.json` `skip` 3。

このうち文で認めない理由を述べているもの: 精度 27（「higher-precision atom set」「at OpenStreetMap precision」を待つ）・部品に合わない 20（「atom cannot be split」「runs through an atom」「no atom carries that line」）・ライセンス不明 18（多くは `needs` の「licence to verify」）・一覧が不完全 1。これらは貸しの間に、描くことで返すもの。

## 3. 否定した見立て

- 「理由の文を正規表現で読めば足りる」: 文の言い換えは無限で、最初に試した広い網は 143 件に当たったが半分は正当な文（「日付が述べられていない」は全典拠に無いなら認める理由）だった。理由は**コード**で書かせ、文の照合は狭い後ろ盾に留めた。
- `atomsOutside` は描かない記録ではない（その土地が別の行政に属したという主張で、別の記録が描く）ので数えない。

## 4. 検査

`tests/no-retreat-gate-checks.test.mjs`（10 本）: 認めない 5 コードと 5 つの言い方が赤／典拠 1 件・同じ URL 2 件・文字列だけ・URL 無し・`lacks` 無しが赤／規則前の形が赤／入れ子・単一の記録・1 文の形を発見し、生成物を除く／貸しが期限日と件数で止まる／リポジトリが今日緑で、全ての貸しに理由・測定日・期限がある。
