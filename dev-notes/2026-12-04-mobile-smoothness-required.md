---
title: 携帯の指操作の滑らかさが runner で全相とも閾値の内側に入ったので、check:smoothness を CI の必須の門にした
date: 2026-12-04
internal: 門の扱いの変更（判定の量と原因の修正は先の記録）。読者に見える挙動は変わらない
---

〈依頼〉携帯の滑らかさを「記録であって門ではない」から門にする。調整役の決定 (B): 判定は描画器に依らない「1 move あたりの主スレッドの仕事」、閾値内に入ったら同じ作業で CI の必須にする。

## 0. 測った（GitHub Actions の runner・SwiftShader・CPU ×4・390×844・5 rep、run 47174113237）
| 相 | 主スレッドの仕事 ms/move（中央値・min–max） | アプリの JS の p95 | 閾値 |
|---|---|---|---|
| pan-touch | 3.3（2.8–3.6） | 4.6 | ≤ 10 / ≤ 16.7 |
| pinch-touch | 7.7（7.2–12.8） | 10.9 | 同上 |
| pan-alerts-city | 7.4（5.8–19.9） | 14.5 | 同上 |

判定は rep の中央値。揺れの幅は pinch-touch と pan-alerts-city の rep4 が外れ値（12.8・19.9）で、残り 4 rep は閾値の内側。pan-alerts-city の p95 14.5 は閾値 16.7 に近く、余裕は大きくない（次に悪化させる変更はこの門が止める）。fps・vsync 落ち・最悪フレームは runner ではソフトウェア描画の速さなので記録だけ（2.3〜2.7 fps）。

## 1. 変えたこと
- `tests/perf-phone-ledger.json` に runner の記録（`interactionRunner`）を入れた。
- `scripts/gate-universe.mjs` の `NOT_YET_REQUIRED` から `check:smoothness` を消した（表は空。理由と消す条件を持つ表の形は残る）。これで check:smoothness の赤は CI の run の赤になる。
- `docs/TESTING.md`・`docs/FILES.md`・`scripts/smoothness-check.mjs` の「まだ必須ではない」の記述を直し、`tests/mobile-smoothness-gate-checks.test.mjs` ⑨ は「必須である」を確かめる。

## 2. 手元の記録
この PC は他セッションの build でメモリが埋まり（空き 4.8〜10.4 GB、build に約 10.4 GB 要る）、負荷の低い時間帯の手元計測は取れていない。手元の記録（`interaction`）は 2026-12-02 のもので、帰属用・判定しない。
