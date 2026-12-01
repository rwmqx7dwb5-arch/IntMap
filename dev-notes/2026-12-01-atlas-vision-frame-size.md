---
title: Atlas の確認画像を最初のコピーから送信サイズで作る
date: 2026-12-01
newsen: Atlas captures map and screen images directly at vision input size, reducing full-resolution canvas copies during a turn.
newsjp: Atlas が地図や画面を確認するとき、最初のコピーから送信サイズで作り、撮影中の大きな画像のコピーを減らします。
---

4K の MapLibre を実 Chromium で描画し、送信画像が 1280×720 でも旧実装は地図だけで 2 回、画面を合成すると 3 回の原寸コピーを作ることを確認した。

地図も説明表示も同じ画面の矩形と縮尺を使う。最初の読み出しで 1280×720 に縮めて、画面全体では同じ縮尺の表示だけを重ねる。修正後は地図だけで 1 回、画面全体で 2 回の 1280×720 の転写となり、原寸の転写はそれぞれ 0 回だった。共有用の出力は 3840×2160。縦長で描画側と画面側のサイズが一致しない場合や、小さい画面での拡大防止も回帰検査に含めた。
