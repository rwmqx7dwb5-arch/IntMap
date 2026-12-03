---
title: 消しすぎも赤にする門（check:histregioncover）・描かない門が束の空白も読む・§4c を「区分自身の日付」に
date: 2026-12-03
pr: 1621
---

〈依頼〉調整役から規則と門の続き 3 件。① `history-coverage.md` §2 の 6 が名指す `check:histregioncover` が実在しなかった（描きすぎだけが赤で、消しすぎ・劣化を赤にする門が無い非対称が残っていた）。② `check:histnotdrawn` が出荷する束の空白（`data/hist-admin-fill.js` の `refused`、`data/hist-coverage-holes.json` の穴）を読んでいなかった。③ `historical-verification.md` §4c が「国の単位の最も遅い設立日を床にする」＝国ごとの床を規則として宣言していた。

## 1. check:histregioncover（新設）

- `scripts/hist-region-cover.mjs`。CShapes の窓 1886–2019 を 5 年おき（28 年）に掃引。0.25° 格子で、Now と同じ名の政体の下・現代の第一級区分の下・その年に区分が描かれていない地面を「消去」として km² で数える。区分自身の `P571`（束の `inception`）がその年より後なら記録された変更として除き、日付が無いことは除く理由にしない（連続が既定）。
- 読み手は `scripts/hist-fidelity.mjs` の `firstLevelAt`（被覆の計器と同じもの。今回 export しただけ）。
- 4 つの面のうち区分と名前をここで測り、国境は `check:bordersame`、基図は `tests/hist-basemap-continuity-checks.test.mjs` に任せる（その 2 つが消えたら赤）。1886 年より前は政体名の語彙が違い Now と同じかを名で訊けないので、測らないと出力に述べる。
- 実測（2026-12-03）: 1951 年 36,356,793 km²（最大）、1981 年 21,772,438、2019 年 6,874,821 km²。上位は CHN・COD・SDN・IRN・SAU・LBY・MNG・DZA。すべて `scripts/hist-region-cover-ledger.json` の貸し（年ごと・期限 2026-12-17・`--update` は下げる方向のみ）。

## 2. 名前の面が見つけた実在の消去と直したもの

- テュルガイ州（`data/hist-admin1.js`・1868–1920）は名をロシア語でしか持たず（`f[0]` が空・`f[9]={ru}`）、地図の読み手 `js/time-admin1.js` `nameOf` は「読者の言語→英語→`f[0]`→空」だったので、英語と日本語の地図で無名だった。
- 出典が書いた名を空より先に出す（`anyLabel`）。CONSTITUTION.md §7 の「出典が書いたラベルは出典の全言語を運ぶ」と同じ線で、利用者に見える挙動の変更はこの 1 点だけ。検査は `nameOf` を実際に評価する。

## 3. check:histnotdrawn が束の空白を読む

- `collectBundles`: `data/hist*`（`.gz` 以外）を形で見つけ、`refused`・`unplaced`・`years[].holes` を 1 件ずつ描かない記録として数える。理由コードは `BUILDER_REASONS` で §3 に分類（`undated`/`no-set-floor`/`before-set-floor` → 上流に日付が無い、`no-identifier`/`never-whole`/`no-outline` → 部品に合わない、`withheld`/`unplaced` → 典拠を挙げていない）。未分類のコードは赤。
- 新しく読んだ分: fill の refused 178 国（undated 164・no-identifier 9・no-set-floor 3・never-whole 2）、穴 6,357 件。どちらも同じ期限の貸しに入れた（合計 8,064 件・133 貸し）。
- `--owed`: 貸しごとの残り／貸した件数と期限までの日数。今日の時点で返済済みは 0（既存の 1,529 件も全部残っている）。

## 4. §4c

「国の `P571` を床にしない。床は区分自身の日付」に改めた。国の単位の最も遅い設立日で国全体を切ることもしない（日付の無い区分は今との連続が既定）。生成器を作り直している地方区分のセッションに同じ文言を伝えた。

## 5. 触った規則の容量

`execution-strategy.md` は 6,139 → 6,134 バイト（行に門を足し、`gate-lists` 規則が同じことを強制している「ゲートを足したらこの表に書く」の一文を外した）。`history-coverage.md` 6,083、`historical-verification.md` 4,434。

## 6. 名前

`history-coverage.md` §2 の 6 が名指す `check:histcontinuity`（今の区分の線が過去の日付で消える km）は PR #1609 が同じ名で定義していたので、この門は `check:histregioncover`（区分の面）とした。§2 の 6 は 4 つの計器を並べる。

## 7. 地図を見るまで完了にしない（規則の追加）

調整役経由の利用者の指摘（1924 年の千島の 1 枚に誤り 4 つ: 千島の区分の歯抜け・樺太に区分の輪郭なし・今の係争の斜線・2008 年に解決した係争の名）を受け、`historical-verification.md` §2 に 6 を足した: 門が緑でも、年と場所を毎回変えて多数撮り、史実と照らして読み、見た年・場所・誤りを記録に残す。`intmap-prod-verifier` の役に同じ観点を足した。
同じ観点を `intmap-round` の §7b の 6（完了条件）にも足した。
