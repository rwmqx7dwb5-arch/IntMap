---
title: 衛星の別品質資産と標高の補正格子を窓で照合する
date: 2026-12-05
newsen: Atlas can filter satellite measurements with a separate quality file from the same scene and use a documented grid to convert elevation references.
newsjp: Atlas で同じ衛星シーンの別ファイルを使って画素品質を判定し、出典と基準面が明示された補正格子で標高を変換できます。
---

資料3 §2.3 の STAC 品質資産を手元の測定帯と同一視していた。異なる原点・セル幅の TIFF を同じ Item から取得し、版と実格子を確かめ、元の測定画素で品質を適用する。測定帯又は品質資産の版が変われば再取得する。

資料3 §10.1 では、測定バンドの垂直基準と補正格子の基準面の対、変換規約、水平格子、取得版を照合する。独立した GDAL 3.12.2・PROJ 9.8.1 で、2×2 の窓を補正した結果が IntMap と 1e-8 m 以内で一致した。回帰では STAC Item の境界、品質資産の版変更、窓の部分取得、補正の基準面と版が食い違う場合の拒否を確認した。
