---
title: 行政制度と時点に応じて地図の表示階層を決める
date: 2026-12-05
newsen: Administrative boundaries and historical labels now share a display hierarchy that can follow the jurisdiction and date. Historical names are anchored before tile generation.
newsjp: 現代と歴史の行政境界および歴史地名に、行政制度と時点に応じた表示階層を適用します。歴史地名は地図タイルを作る前に表示位置を決めます。
---

- 元データの行政レベルや出典・有効期間を維持したまま、描画用の階層を別に決める。元データ、管轄域と有効時点を指定する規則を共通化した。追加の境界ポリゴンは同梱せず、地図が使用中の国または構成国の形を参照する。
- 根拠は OpenStreetMap Wiki の[日本の境界タグ](https://wiki.openstreetmap.org/wiki/Japan_tagging)、[中国の境界タグ](https://wiki.openstreetmap.org/wiki/China/Boundaries)、[OpenHistoricalMap の管轄別境界タグ](https://wiki.openstreetmap.org/wiki/OpenHistoricalMap/Boundaries)。プロイセンの範囲・期間は [Wikidata Q27306](https://www.wikidata.org/wiki/Q27306) を付けた OpenHistoricalMap の記録を使う。規則がない地点は従来の元データに基づく階層で描く。
- 歴史地名は従来どおり名前の対象となる部分を選び、その内部に一点を生成する。タイルごとの分割から同じ名前の候補が増えるのを防ぎ、記録を開くための識別子と広さの情報を保持する。
- 現代の市町村以下のラベルには、現在使用しているタイルから行政上の役割を確認できる場合に設定できる。現行 OpenFreeMap の集落名ポイントにはその情報がない。

- 実タイルで同じ座標とズームを再現し、階層別の描画フィルターで写真の範囲が約2.7秒で描画された。描画属性ごとに地理判定をする試行では約24秒だった。大きな管轄域の判定には互いに重なる範囲で正確に切り出した外形を使い、範囲をまたぐ線は元の外形で判定する。
- 公開用ビルドの実ブラウザーで、写真と同じ1950年の座標・ズーム、ズームを上げたときの州境、1900年のドイツ、独立後のウクライナ、現代の愛知・深圳・カリフォルニアを確認した。写真の位置とズームではウクライナSSRとラトビアSSRの名称がそれぞれ1回表示された。
- 表示階層の判定は現代の詳細ズームか年代の選択時に読み込む。大きな歴史上の管轄域を切り出す処理も必要なときに読み込む。
- 履歴リンクを直接開いたときも、同じ日付の国境の形が届けば表示済みの行政区分を再判定する。別の日の国境や、読み込み中に置き換えられた形は使わない。
