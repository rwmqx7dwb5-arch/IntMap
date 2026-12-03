---
title: 起動予算の天井ファイルと、それを下げるだけの bot PR をやめ、基準を「その build が乗った main の実測」にした
date: 2026-12-02
internal: 開発基盤の整理。利用者に見える挙動は変わらない（起動費用を守る門の基準の持ち方だけが変わる）
---

〈依頼〉 技術的官僚主義を除く。`tests/perf-baseline.json` の天井を下げるだけの bot PR
（「perf: lower the start-up budget's ceilings to what main measured」）が 2026-11 に **29 本**あった。
毎回 CI を 1 周し、並行した人の天井更新（#1559 など）とぶつかって main が赤になったこともある。
利用者への価値は「天井を実測に追随させること」だけだった。

## 0. 測った・分かったこと

- 天井は `tests/perf-baseline.json`、下げるのは `.github/workflows/perf-ceiling.yml`（main の CI 完了後に
  `perf-budget.mjs --tighten`→bot PR→`land-bot-pr` が `require-current` で着地）、上げるのは PR が
  `--update`、deploy 行は週次の企業 bot が `--raise-own`。つまり**同じ事実（main は今いくらか）を 4 つの
  仕組みが写し合っていた**。
- 守っていた力は 1 つ: 「build が、乗った main の実測を幅（`max(0.5 %, 2 kB)`・個数は 0）を超えて上回ったら赤」。
  追随は、その基準を最新に保つためだけの手間だった。

## 1. 何を消し、何が役目を引き継いだか

| 消したもの | 引き継いだもの |
|---|---|
| `tests/perf-baseline.json`（天井の保存） | main の push ごとに CI の `build` が上げる `perf-measured-<attempt>`（30 日保持）。`check:perf` が `gh` で、build が乗った main の commit（実測が無ければ最も近い祖先）の分を引く |
| `.github/workflows/perf-ceiling.yml`・`--tighten`・`tighten()`（bot の追随） | 追随そのものが不要（基準＝実測なので、ずれない）。29 本/月の bot PR と CI 1 周が消える |
| `--update`・`raise()`（PR が天井を上げる） | 変更の dev-notes の front matter `perf-growth: <行>`。判断が PR の diff に残る（共有ファイルを触らない） |
| `--raise-own`・`raiseBy()`・companies-refresh の天井更新（週次 bot の自己申告） | `ownGrowth()` を check:perf が直接使う: deploy 行（`dist.total/data/assets`）は**変更が git に足した配布バイトの分だけ**許す。bot は何も書かない |
| `land-bot-pr` の `require-current` モード（perf bot だけが使っていた） | 無し（使い手が無くなった） |
| `mergeClash()` と、台帳を足し算で合流させる宣言（perf-baseline が唯一の使い手） | 台帳が無いので不要。merge driver の `intmap-clash-by` の仕組み自体は汎用なので残した（宣言は今は無い） |
| スラック表示（天井が測定より上にどれだけあるか） | 基準が実測そのものなのでスラックは 0 |
| `tests/perf-baseline-auto-tighten-checks.test.mjs`、perf-measure-parity ④、merge-driver の perf 行 | `tests/perf-ceiling-no-bot-prs-checks.test.mjs`（judge を合成の build 報告で駆動: 全種の行・幅の縁・宣言・配布バイト・基準なし・CI の配線） |

## 2. 基準が取れないとき（決めたこと）

`gh` が無い・ネットワークが無い・main の直近 100 commit に保存された実測が 1 つも無い、のとき:
**増加行は判定せず、そう言う**（CI は `::warning`）。locale 規則と起動段の宣言（基準を要さない規則）は
そのまま赤にする。赤にし続けると全 PR が止まり、黙って通すと見えなくなる——中間として「言う」を選んだ。
この変更の初回（まだ main が実測を上げていない間）と、main の CI が 30 日止まったときだけ起こる。
`--base <ファイル>` で名指した実測とも比べられる（ローカルの検証用）。

⚠ 基準は「親 commit の実測」で、保存された天井より厳しい（天井は実測より最大 1 幅上にあった）。
その分の差は 1 幅（0.5 % か 2 kB）で、churn のための幅は同じ値のまま。

## 3. 確かめたこと

- 合成報告の単体（`tests/perf-ceiling-no-bot-prs-checks.test.mjs`）、既存の `perf-startup-and-cache`・
  `companies-perf-own-bytes`・`perf-measure-parity`・`generated-file-merge-driver`・`audit-sweep-0927` が緑。
- 実 build の実測と、わざと起動費用を増やした一時変更で赤になることは §4。

## 4. わざと増やして赤にした（一時変更・commit せず）

実 build（この worktree・Vite 8）で、無改造の build の実測を `--report` で取り、それを `--base` にして judge した: 全行 0 差・`within budget`。
次に `src/main.js` の末尾へ約 358 kB の文字列定数（`window.__perfProbe = …`）を**一時的に**足して再 build し、同じ基準で judge した:
`eager.raw` +349.6 kB・`eager.gzip` +223.2 kB・`eager.brotli` +61.8 kB がそれぞれ「基準＋幅（24.6 / 8.2 / 6.2 kB）を超えて増えた」で **赤**、
メッセージは `perf-growth: eager.raw` の書き方まで言う。変更は `git checkout src/main.js` で戻した（commit していない）。
`gh` 経路は、実リポジトリの `origin/main` の commit に対して `referenceFor()` が保存済みの実測（252 chunk）を引くところまで実測した。
（ローカル worktree の dist/data は data-assets が全部は置かれないので boot-plan の行が赤になる。実環境ではなく worktree の都合で、増加行の判定とは別。）

## Follow-up: `js/geo-ml.js` `metrics` export

The dead-export gate (R175 ③) counted `metrics` in `scripts/perf-budget.mjs` as a reach for `js/geo-ml.js`'s
`export function metrics` (same name). Rewriting perf-budget removed that accidental reach; nothing imports
geo-ml's `metrics`, so it is now a private function. Behaviour is unchanged.
