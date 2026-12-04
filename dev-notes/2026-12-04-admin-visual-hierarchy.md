---
title: 現代と歴史の地図で行政境界を4段階で描く
date: 2026-12-04
newsen: The map uses gold, lavender, and blue-gray strokes and smaller labels to distinguish administrative levels alongside the existing national borders.
newsjp: 現代と歴史の地図で、行政区画の階層を淡金・薄紫・青灰の境界線とラベルの大きさで見分けられるようにしました。
---

- 現代タイル、歴史タイル、同梱・補完・継承線の描画規則を共通化した。言語や基図を切り替えても、歴史ラベルは階層の色を保つ。現代タイルにある第3階層以下も z8 から表示する。
- 日本の OpenFreeMap 実タイルで、境界に `admin_level` があり、都市や集落の地名ポイントには行政レベルがないことを確認した。都市ラベルを行政区画名へ読み替えず、歴史区分の時代判定と原典分類を保持した。
- 回帰検査は、ズームごとの線幅とラベル比率、歴史ラベルを生成する経路、境界線とラベルの色の一致、第三階層の歴史形状への操作を確認する。
- 行政区画の描画をモジュールから直接参照するようにし、旧 `window.IntMapBorderStyle` の参照3か所を削減した。国境用の参照1か所を維持する。
