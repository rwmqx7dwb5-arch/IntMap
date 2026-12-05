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

- 1898年の江西省の復元範囲183,127.73 km²内では、行政区分の被覆が2,528.20 km²から183,127.73 km²に増えた。増加分のうち180,567.28 km²が現代の中国陸域に重なる。
- 1787年のスペインの27区分の復元範囲448,352.46 km²内では、行政区分の被覆が3,929.82 km²から448,352.46 km²に増えた。増加分のうち442,714.37 km²が現代のスペイン陸域に重なる。いずれも図形の和集合を EPSG:6933 で測定した。
- 現代の陸域全体を固定した比較では、中国が518,477.11 km²から699,044.39 km²（5.53%から7.46%）、スペインが27,585.55 km²から470,299.92 km²（5.44%から92.82%）になった。
- [共同クラウド生成](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47501106561) で各図形の詳細輪郭を保って配信用に処理した。固定入力と納品ファイルの SHA-256 を照合し、既存256件の図形・日付と海岸マークを比較した。収録データには各出典と図形の紐づけを保持する。
