---
title: 宇宙モードの右ドラッグでその場から見回せるようにした
date: 2026-11-29
newsen: In space mode, drag with the right mouse button to look around from your current position. Drag with the left button to orbit the selected body.
newsjp: 宇宙モードで右ドラッグすると、その場から上下左右を見回せます。左ドラッグでは選んだ天体の周りを回れます。
---

右ボタンでドラッグしても左ボタンと同じ軌道角を変更し、観測位置が移動していた。
右ドラッグはカメラ座標系で向きを変える。天体を選ぶと再びその天体が画面中央に入る。
左右の入力を同じ移動量で再現し、カメラ位置と描画用の行列を比較した。
画面の上方向と地軸の角度には、描画に使うカメラの向きを反映した。地球の円盤から視線を外してズームしても地図へは戻らず、地球を向き直すと再び地図へ移れる。
