---
title: セント・ジョン島の1775年の3郡とNewberry全米郡原本の照合
date: 2026-12-04
perf-growth: dist.total, dist.data
newsen: Chronos shows the three counties of the Island of Saint John in 1775. The boundary card links the historical plan and the township survey.
newsjp: Chronosで1775年のセント・ジョン島の3郡を表示します。境界情報から当時の郡の地図とロットの測量図を確認できます。
---

## 1775年のセント・ジョン島

[サミュエル・ホランドの1775年図](https://www.argomaps.org/maps/commonwealth:6t053n77m/)の郡の割当表で67ロットを確認し、[プリンス・エドワード島州の公開測量図](https://data-princeedwardisland-peigov.hub.arcgis.com/datasets/02e7785701f6450680c22a6c0dcd152b)を郡別に結合した。ジョージタウン王領は原図の記載に基づきキングズ郡に加えた。[現行の公文書に残るロット番号](https://www.princeedwardisland.ca/sites/default/files/publications/20201124truwww.pdf#page=1)

州の投影座標系 NAD83(CSRS) / Prince Edward Island（EPSG:2954）の測量図は2 mの許容差で取った。WGS84への変換と小数点以下6桁への丸めは配信用で、18世紀の海岸線の精度は示さない。原図に所属がある範囲を使う。

1775年7月1日の第2級行政区分をNatural Earthの現行州形状の範囲で測った。土地比較の面積は0.00から5,335.05 km²に増えた。分母5,687.74 km²の93.8%で、復元した3郡の形状全体は5,667.44 km²。州の測量図とNatural Earthの汀線に差がある。サマーサイドはプリンス、シャーロットタウンはクイーンズ、ジョージタウンはキングズに入る。

## Newberryの全米郡原本

[Newberry Libraryの全国版](https://publications.newberry.org/ahcb/pages/United_States.html)の版2.0を、配布ファイルのSHA-256 `230de731ef2039112c1a57453d53182025b76b674eb812e141f437d15d9d558a` で固定した。旧ZIP内の表記に代わる[現行の配布条件](https://publications.newberry.org/ahcb/downloads/index.html)に従い、CC0 1.0として扱う。

[クラウドでの原本監査](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47393698887)で17,727図形、49,144,405頂点、50州とワシントンDCの収録状況を照合した。1775年のサフォーク、ウェイク、フィラデルフィアおよび北西部領土のワシントン、ハミルトンの成立日について、指定地点が原本のその版に属し、対応する引用を持つことを確認した。地域別候補に法的管轄、郡・教区・司法区の種別、変更理由、法令等への引用と原本の照合キーを保持する。

[管轄・区分別のクラウド生成](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47397307024)で113ファイルを生成し、[全国の面積比較](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47411042263)で50州とワシントンDCの現行基準図に対して7日付を測った。基準図の面積は9,510,349.18 km²で、図形に含まれる水域も分母に入る。Newberryの郡相当図形を既存の第2級区分と合算した候補面積は1775年7月1日で902,737.65→904,184.50 km²、2000年12月31日で8,425,308.77→9,316,209.89 km²。2000年末のアラスカでは37.989→96.619%となる。これは原本候補の比較で、公開地図の測定値は別に確認する。

公開用の既存図形と原本の識別子・版・日付が一致した17,414件に法令等の出典を結合した。図形は同一のものを再利用する。原本の分類で郡相当以外の790件にも区分種別を保持し、日付が一致した13,458件では旧版の有効期間に原本どおり最終日を含めた。北西部領土の全38版は既存の図形と個別に照合した。Alaskaの原本が統計用の国勢調査地域と記した版は、その種別を市・自治郡と区別して表示する。[照合時に固定したOpenHistoricalMapのタグ原本](https://github.com/rwmqx7dwb5-arch/IntMap/releases/tag/source-ohm-newberry-b292357f8add)
