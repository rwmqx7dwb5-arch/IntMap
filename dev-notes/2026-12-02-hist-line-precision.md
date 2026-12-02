---
title: 歴史の国境線の精度を記録ごとに測り、位置が数 km ずれる記録（Cliopatria・年別の枚）の線を概略の破線で描く
date: 2026-12-02
newsen: Historical borders drawn from coarse sources (Cliopatria and the historical-basemaps sheets), which measure several kilometres off where the boundary ran, are now drawn as dashed approximate lines; stretches redrawn along a documented river or wall stay solid.
newsjp: 位置が数 km ずれていると実測された典拠（Cliopatria と年別の歴史地図）から描く過去の国境を、概略の破線で描くようにしました。史料に基づいて川や城壁の実形で引き直した区間は実線のままです。
---

〈依頼〉すでに描いている歴史の国境・区分の線のうち、今と実際に違っていた区間の精度を測り、悪い順に引き上げる。
歴史学的に位置が分かっていない区間は、元の資料の精度のまま「概略」と示す（`.agents/rules/historical-verification.md` §0）。

## 0. 計器（`scripts/hist-line-precision.mjs`・新設・何も書かない）

描かれる線の母集合は `data/border-coast.js` が印を付ける全束（手書きの一覧ではない）。3 つを分けて測る。

1. **生成時に失った精度**（単純化の許容値＋丸め。束自身の `precision` / `tolerance` / `decimals` から）
2. **記録そのものの粗さ＝継ぎ目の測定**。細かい記録が引き継ぐ日（CShapes 1886-01-01・OHM 1689-01-01）の前夜と当日は同じ世界なので、
   前夜に描いていた記録の線と、当日の細かい記録の線の距離（25 km 以内・1 km ごと）がその記録の位置の誤差になる。
3. **読者に見えるずれ**（z4 / z6 / z8 の画素）。今の線から `PRESENT_EPS_KM`（7 km）以内の区間は連続性の作業の対象として別に数える。

### 継ぎ目（km）

| 記録 | 相手 | 中央値 | p75 | p90 | 1 km 未満 |
|---|---|---|---|---|---|
| OpenHistoricalMap（`hist-borders`） | CShapes 1886 | 1.28 | 3.11 | 8.73 | 42% |
| Cliopatria（`hist-clio`） | CShapes 1886 | 5.74 | 13.77 | 21.10 | 13% |
| Cliopatria | OHM 1689 | 4.35 | 10.20 | 17.85 | 13% |
| 年別の枚（`hist-eras`） | CShapes 1886 | 6.16 | 11.16 | 17.60 | 8% |
| 年別の枚 | OHM 1689 | 8.11 | 15.22 | 20.61 | 7% |
| 枚の残り（`hist-eras-rest`） | CShapes 1886／OHM 1689 | 6.07／8.82 | 13.99／16.01 | 20.44／21.13 | 18%／7% |

### 生成時に失った精度（束の宣言から）

OHM 由来の 3 束と調査・復元の束は 0.004°＋4 桁（≤0.45 km。z8 以上は `data/border-detail` の詳細線）、Cliopatria は 0.002°＋3 桁（≤0.29 km）、
枚は 0.001°＋3 桁、CShapes は無単純化 5 桁。**例外**: CShapes の 155 環（オスマン帝国 1886〜1920 年の 7 行・ヒヴァ・1920 年のソ連）が旧 0.008°／3 桁の
まま残っていた（元データの頂点が出荷線から中央値 45 m・p90 0.52 km・最大 0.91 km）。穴埋め（`hist-admin-fill`）は 0.01°（≤1.1 km・今の線と同じ所は連続性の作業が今の線に替える）。

### 順位（掃引した 23 年の「今と違う km × 誤差 km」の和）

| 順 | 記録 | k(km·km) | 1500 年の今と違う線 | 誤差 | z6 で |
|---|---|---|---|---|---|
| 1 | 年別の枚（`hist-eras`） | 94,702 | 558,219 km | 8.1 km | 約 10 画素 |
| 2 | 枚の残り（`hist-eras-rest`） | 71,701 | 464,240 km | 8.8 km | 約 10 画素 |
| 3 | Cliopatria | 10,827 | 218,488 km | 5.7 km | 約 7 画素 |
| 4〜 | OHM 地方区分・OHM 国境・復元・穴埋め | 3,743 以下 | — | ≤1.3 km | ≤1 画素 |

**ずれの大部分は IntMap が生成時に落とした精度ではなく、典拠そのものの粗さ**（OHM の 4〜7 倍）。しかも Cliopatria は線に精度の分類を
持たず実線で描かれ、枚は上流の分類 3（国際法で定められた境界）の行も同じだけずれていた——分類は境界の法的な性質で、描き方の精度ではない。

## 1. 直したこと: 測って粗い記録の線を概略として描く

- `js/border-coast.js` `RECORD_PRECISION`: 継ぎ目の中央値が z6 の 1 画素（緯度 45° で 1.73 km）を超える記録（Cliopatria・枚・枚の残り）。
  `wholeLines` はその記録の線を `BORDERPRECISION: 1` の地物として出し、既存の破線と z8 の「概略の境界」ラベルがそのまま効く。
  多角形の属性・塗り・名前・説明（上流の分類の文）は変えない。OHM・CShapes など載っていない記録は従来どおり。
- `js/hist-courses.js` `pieces`: 史料が川・城壁に沿っていたと述べて実形で引き直した区間を、記録の線から切り分ける（つなげば `runs` と同じ線）。
  その区間は実線で、多角形の上流の分類も引き継がない。
- 共有辺の 1 回描き（`strokedOnce`）は先に来た線を残す。細かい記録の線（CShapes・OHM）は先に並ぶので、切り口の辺は実線のまま。

## 2. この PR でしていないこと（理由つき）

- **CShapes の旧精度の 155 環の切り直し**は branch `feat/hist-cshapes-recut` に分けた（`scripts/histborders/precision.mjs` `sameOutlineWithin`：
  出荷行が「審査を当てた元データを旧い切り方で粗くしただけの形」なら元の精度へ。735 行が細かくなり、手で直した東西ドイツの 5 行は残る）。
  CShapes のバイトが変わると、連続性の索引・愛知の内部境界・OHM 後期・Cliopatria・枚の残り・海岸の補正・川の区間を全部作り直す必要がある
  （どれも CShapes の sha256 を基準に持つ）。OHM 後期は上流の再取得が要り、上流の変化が混ざる。並行の作業（Cliopatria v0.2.2 への更新）が同じ束を再生成するので、
  その merge のあとに 1 回で作り直す。
- **典拠の差し替え**（1689 年より前の OHM の関係、各国の歴史 GIS）は、継ぎ目の測定で OHM が 4〜7 倍細かいことは示したが、
  1689 年より前の OHM の関係の位置の精度はまだ測っていない（出典タグを持つ関係が面で覆うのは 500 年 4.5 Mkm² など一部・`dev-notes/2026-10-05-hist-border-refine.md` §4）。

## 3. 検査

`tests/hist-line-precision-checks.test.mjs`: 区間に切った線をつなぐと引き直した線と同じ／概略の記録は破線・川の区間は実線で上流の分類を持たない・
多角形は変わらない／載っていない記録は従来どおり／載っている記録は印の付いた束で、測定が 1 画素を超える。
