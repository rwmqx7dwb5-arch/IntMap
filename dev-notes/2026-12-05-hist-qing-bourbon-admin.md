---
title: 1898年の江西省と1787年のスペインの歴史行政界
date: 2026-12-05
perf-growth: dist.total, dist.data
newsen: Chronos adds Jiangxi in 1898 and 27 districts of Bourbon Spain in 1787. The boundary cards describe the source maps, reference years and limits of the reconstruction.
newsjp: Chronos に1898年の江西省と1787年ブルボン期スペインの27区分を追加します。境界情報で原図、対象年、復元精度を確認できます。
---

〈依頼〉同時代の史料を使い、近世の行政区分の未被覆域を複数大陸で復元する。

## 史料と期間

- 江西省。[1898年 Edward Stanford の地図](https://www.loc.gov/item/2006458459/) の印刷された省境をたどり、グリニッジ基準の経緯線に合わせた。測定対象から外した経緯線交点で照合した残差は約0.05度。市街地を使った独立の位置合わせと[1896年 李沛霖の図](https://www.loc.gov/item/gm71005083/) も照合した。南昌・贛州・上饒は内側、武漢・長沙・広州は外側にある。参照年は1898年の1年とした。カードでは省境の概略精度と表示の簡略化を別々に示す。
- スペイン。[国土地理院のベクトル配布図14003](https://centrodedescargas.cnig.es/CentroDescargas/busquedaRedirigida.do?ruta=PUBLICACION_CNIG_DATOS_VARIOS%2FaneTematico%2FEspana_Organizacion-administrativa-y-territorial-borbonica_1700-1799_mapa_14003_spa.zip) は1787年の色面を持つ。[編纂・原図一覧](https://www.ign.es/web/resources/docs/IGNCnig/ANE/Capitulos/06_Referenciashistoricas.pdf) が依拠する1789年 Imprenta Real 刊行の『España dividida en provincias e intendencias』と照合し、略号が同じ飛び地を同じ区分に結合した。既存の同階層の四区分はそのまま表示する。候補のセビリア図形はジブラルタルを含むため保留した。レケナはクエンカ、アルバセーテはムルシア、サンタンデールはブルゴスになる。図形は650万分の1の原図の精度で、参照年は1787年の1年とした。

## 図形の面積照合

- 江西省候補の183,134 km²の輪郭内で、1898年の行政区分被覆は2,528 km²から183,134 km²になる。現代の Natural Earth 中国陸域937万5,215 km²を固定した比較では51万8,841 km²から69万9,447 km²になる。この分母は現在の陸域で、清の領域面積を表さない。
- 現代の Natural Earth スペイン陸域506,885 km²を同じ分母に固定すると、1787年の被覆は27,616 km²（5.45%）から470,657 km²（92.85%）になる。二つの比較とも既存・追加図形の和集合を EPSG:6933 で計測した。
- 2資料は[共同クラウド生成](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47428029474) で同時に処理した。固定入力と納品ファイルの SHA-256 を照合し、既存256件の図形・日付と海岸マークを比較した。収録データには各出典と図形の紐づけを保持する。
