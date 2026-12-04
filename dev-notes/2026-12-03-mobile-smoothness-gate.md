---
title: 携帯の指操作の滑らかさを「記録であって門ではない」から門にした——未達・CI 未編入（閾値の外にある間は check:smoothness が赤）
date: 2026-12-03
internal: 門と計測の仕組みの変更と、凡例の再配置の無駄を外したもの。読者に見える滑らかさの改善は runner で測ってから述べる
---

〈依頼〉携帯の滑らかさ（16.7 ms 超のフレーム・vsync 落ち・タッチ遅延）を「a record, not a gate」としていた計器を、利用者が体感する閾値で赤になる門にし、超えているなら原因を測って直す。

## ⚠ 状態: 未達・CI 未編入
- 3 つの指の相（pan-touch・pinch-touch・pan-alerts-city）はどれも閾値の外（手元の帰属用の記録で pan-alerts-city の vsync 落ち 44〜94%）。
- `npm run check:smoothness` は閾値の外・記録なし・相や指標の欠けのどれでも exit 1（「測っていない」は合格ではない）。
- CI の必須の門には**まだ入れていない**（調整役の決定: 直し終わるまで全セッションの PR を止めない）。`scripts/gate-universe.mjs` の `NOT_YET_REQUIRED` に理由と「消す条件: runner の記録が全閾値内」を書き、CI は赤を「まだ必須ではない」と理由つきで印字する（隠さない）。閾値の内側に入ったら、この 1 行を消して必須にする。

> **2026-12-04 追記: 判定する量を替えた。** runner（GPU 無し・SwiftShader）では指の相がどれも 2.7〜4.7 fps で、フレームの数は描画器の速さを測っていた。判定は「1 move あたりの主スレッドの仕事」（`mainMsPerMove` ≤ 10 ms・`appMsP95PerMove` ≤ 16.7 ms）に移し、下の 4 つは記録だけになった。経緯と測定は `dev-notes/2026-12-04-exempting-ledgers-finish.md`。下の節はこの日の判定の記録として残す。

## 閾値（この日の判定。2026-12-04 に上の追記のとおり替えた）
vsync 落ち（25 ms 超）≤ 5%（60 Hz で毎秒約 3 回を超えるとカクつきとして見える）／最悪フレーム（p99）≤ 50 ms（3 リフレッシュ・Long Task と RAIL の線）／タッチ遅延 p95 ≤ 33.4 ms（2 リフレッシュ）／平均 ≥ 55 fps。16.7 ms 超の割合は、次のリフレッシュに間に合ったゆらぎも数えるので記録だけ（度数分布も出す）。判定は rep の中央値。

## どこで測るか
この PC は他セッションの負荷で CPU 91〜100%、同じコードで run ごとに中央値が最大 40 ポイント動き、合否を信頼できない。判定は GitHub Actions の runner の記録（台帳の `interactionRunner`）だけで、`.github/workflows/mobile-smoothness.yml`（手動起動）が build → 第三者の応答を記録 → 同じ run の中で再生しながら 5 rep 測り、rep ごとの値・中央値・min/max を job summary と artifact に出す。runner に GPU は無く、描画器（SwiftShader 等）をページ自身に訊いて記録する。手元の記録（`interaction`）は原因の帰属だけに使う。

## 直した原因
pan-alerts-city では 1 回の指パン（16 move）で約 2,400〜3,600 回の強制レイアウトが起き、約 2,090 回は凡例の列全体の再配置（障害物の走査）だった。入口は 2 つで、どちらも本文が変わるだけで列ごと再配置していた。凡例のサイズの変化は既に ResizeObserver が拾っているので、冗長な 2 つの呼び出しを外した（表示される情報は変えていない）。
- 警報パネル: `panel.open()` のキーが本文（更新時刻・件数）を含んでいた（8 秒で 25 回書き換え）。
- 風の凡例: 本文を書くたびに無条件で `_tileLegends()` を呼んでいた（moveend → load ごと）。

## 残り（このセッションで続ける）
runner での実測、`mobile.float-scan`（1 パン約 1,045 回の getComputedStyle。凡例の再配置に連鎖していると推定・未検証）、pan-touch / pinch-touch の「other」（WebGL のシェーダのリンク確認の同期待ち `getProgramParameter`・worker との受け渡しが上位。指の相への帰属は未了）。
