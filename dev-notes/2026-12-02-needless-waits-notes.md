---
title: 根拠の無い待ち 3 件と、保険の注記 1 件を除いた（水域の二度打ち・描画の 700ms 刻み・レイヤー欄の固定遅延・「その他」の注記）
date: 2026-12-02
newsen: Atlas draws maps as soon as the map can take them instead of in 0.7-second steps, a bay or lake is looked up once, and the layer list appears at once.
newsjp: Atlas の地図描画は、描ける状態になった瞬間に進みます。湾や湖の検索は 1 回で済み、レイヤー欄はすぐに出ます。
---

〈依頼〉 規則や防御のつもりで、利用者の待ち時間・表示を悪くしていた 4 件を直す。待ち時間はコード上の定数からの見積もりで、実行時の実測は本番検証の節に書く。

## 0. 何が起きていたか／何を直したか

1. **水域ジオコードの二度打ち**（`js/atlas-console.js` `resolveHlTargetRaw`）。水域らしい名前（…湾・Bay 等）は 2 周のループで、2 周目は 1 周目と**同じ**問い合わせ（`_getGV` はキャッシュ済み、`_nomExtent(nm, gv)` は同じ引数）を 900ms 空けて送っていた。`_nomExtent` は通信失敗を `null` に潰すので、失敗と見つからないを区別できず、`one-pass-or-a-reason.md` §5 の「観測された失敗のあと・前回と違うこと」を満たさない。1 回にした。#R117（伊勢湾が別の場所に描かれる）を守っていたのは再試行ではなく直後の `if(isWaterQ) return null`（見つからなければ正直な不在、AI の輪郭には落ちない）で、これは変えていない。
2. **描画の 600/700ms ポーリング 12 か所**（`atlas-cap-map.js`・`atlas-cap-research.js`・`atlas-console.js`）。ハイライト・多角形・線・ピン・勢力図が各自「描けるまで 700ms 刻みで 6〜8 回」を持っていた。`js/atlas-paint-wait.js` の 1 本（`makePaintWhenDrawable`）に寄せ、エンジンの `whenCanDraw()` が答えた瞬間に描く。ハイライトだけが持つもう一つの理由（国データ未着）は `ensureData()` を待つ。柵は 6 秒 1 つ（旧ループの最長 5.6 秒に合わせた。`whenCanDraw` はフレームの出ないタブで答えないので、柵が無いと「地図読込中」の正直な返答が来なくなる）。
3. **レイヤー欄の固定遅延**。`layer-packs.js` の時間帯行（1000ms）と GIBS 科学レイヤー行（800ms）、`map-ui.js` のプリセット（400ms）と取込ボタンの再マウント（1500ms）。履歴（`git log -S`）では 2026-06 の初期の一括コミット（R9/R20/R38/R41）で入った起動順の保険で、防いだ不具合の記録は無い。今は `#layer-dropdown` が index.html に静的にあり、`buildUI`/`mount` は冪等、パネルは開くたびに並べ直され（`layer-dropdown.js`）、作り直しで消える取込ボタンは `data-lyr-tool` の印で救われる（`data-layers.js`）。同じファイルの他の行（189・548・896・1343）は元から遅延 0。遅延を外した。
4. **「その他」の常時の保険文**（`data-layers.js`）。「動作しない場合や不完全な場合があります。」を群ごと消した。ロケール 4 本の対応語、CSS 2 件、掃除の 1 行も同時に消した。どのレイヤーが壊れているかの調査はこの作業の範囲外で、壊れているものを見つけた時は群への注記ではなくそのレイヤーを直す。

## 1. 消したあと、何が同じだけ働いているか

| 消したもの | 引き継いだもの |
|---|---|
| 水域の 2 周目 | 1 周目の同じ問い合わせ。#R117 の砦は `if(isWaterQ) return null` |
| 12 か所の手書きポーリング | `atlas-paint-wait.js` の 1 本（エンジンの `whenCanDraw`＋国データ待ち＋ 6 秒の柵） |
| 固定遅延 4 件 | 冪等な構築・開くたびの並べ直し・`data-lyr-tool` の救出 |
| 「その他」の注記 | 無し（利用者への情報は減っていない: 壊れているレイヤーを名指した注記ではなかった） |

## 2. 検査

`tests/needless-waits-notes-checks.test.mjs`: 水域の問い合わせが 1 回で #R117 の返しが残ること／painter が時計でなくエンジンを待つこと（挙動）／固定遅延が無いこと／注記がコード・ロケールに無いこと。

## 床の更新

`tests/i18n-coverage-floor.json` を `--update-floor` で下げた（各言語の positional 1 行・fr/ko/zh/zh-hans の keyed 1 行）。消したのは常時表示の注記 1 本で、その役目は「実際に壊れているレイヤーだけを個別に述べる」ことへ移る（上記）。能力は下がらない。
