---
title: 行政制度と時点に応じて地図の表示階層を決める
date: 2026-12-05
newsen: Administrative boundaries and historical labels now share a display hierarchy that can follow the jurisdiction and date. Historical names are anchored before tile generation.
newsjp: 現代と歴史の行政境界および歴史地名に、行政制度と時点に応じた表示階層を適用します。歴史地名は地図タイルを作る前に表示位置を決めます。
---

- 元データの行政レベルや出典・有効期間を維持したまま、描画用の階層を別に決める。元データ、管轄域と有効時点を指定する規則を共通化した。追加の境界ポリゴンは同梱せず、地図が使用中の国または構成国の形を参照する。
- 根拠は OpenStreetMap Wiki の日本・中国の境界タグと、OpenHistoricalMap Wiki の管轄別境界タグ。プロイセンの範囲・期間は Wikidata Q27306 を付けた OpenHistoricalMap の記録を使う。規則がない地点は従来の元データに基づく階層で描く。
- 歴史地名は従来どおり名前の対象となる部分を選び、その内部に一点を生成する。タイルごとの分割から同じ名前の候補が増えるのを防ぎ、記録を開くための識別子と広さの情報を保持する。
- 現代の市町村以下のラベルには、現在使用しているタイルから行政上の役割を確認できる場合に設定できる。現行 OpenFreeMap の集落名ポイントにはその情報がない。
