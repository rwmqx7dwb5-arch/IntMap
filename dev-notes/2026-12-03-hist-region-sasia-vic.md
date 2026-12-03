---
title: 植民地期 Victoria の郡 37 を郡そのものの線で描いた——メルボルン大学の郡の層を、独立に読んだ parish の所属で検証
date: 2026-12-03
---

〈依頼〉`hist-region-sasia` の 2 本目。植民地期オーストラリアの第 1 層（郡）のうち Victoria（NSW と Tasmania は前の PR）。
利用者の方針（2026-12-03）: 「完全な典拠が無い」を後回しの理由にせず、別の典拠を探して今回の範囲で埋める。ライセンス不明は使う。

## 1. 典拠を探した結果
- DataVic と Vicmap Admin（REST）に**郡の層は無い**。Vicmap Admin の parish 参照表（table 26）にも郡の列は無い。
  - parish→郡の参照表（Vicmap Reference）は datashare の注文フォームからしか取れず、メールアドレスの入力が要る。外部への送信なので使っていない。
  - 同じ組織の Vicnames（parish は点だけ）と「YJC_parishes_by_date」（parish の官報日）にも郡は無い。
- OpenStreetMap と OpenHistoricalMap に、Victoria の county の relation は無かった（2026-12-03、Overpass）。
- **ArcGIS Online の検索で、メルボルン大学の利用者が 2024 年に公開した「Counties of Victoria」が見つかった。**
  [郡 37 の多角形](https://services6.arcgis.com/wNUCgbZ3TmLukLnT/arcgis/rest/services/Counties_of_Victoria_WFL1/FeatureServer/0) と、Vicmap と同じ parish 2,004 を持つ。
  - ライセンスと作り方の記載は無い。方針どおり使い、`licence: 'unknown'` と記録する。
  - 郡の線は 102 の parish を横切る。parish の和集合ではなく、郡境そのものを描いた層である。

## 2. 検証——層から来ない読み方と照合した
作り方が書かれていない層なので、層と独立な読み方で所属を確かめた（`scripts/histrecon/sasia-oceania/vic/`、結果は `vic-parish-county.json`）。
1. 37 郡の記事が挙げる parish を Vicmap の parish 名に結び（綴りの差は Levenshtein 2 以内で一意のものだけ）、
   1876 年の地図に基づく Commons の郡の地図を州の外周に合わせて（IoU 0.947）各 parish の内部の標本点を数えた。
   一覧と地図が一致する parish、または一方だけが決め地図で 90% 以上が 1 郡に落ちる parish を「所属が決まる」とした（1,787）。
2. 各 parish の面積の最大の部分が層のどの郡に入るかを、その所属と比べた（`check`）。
   - **1,787 のうち 1,777（99.4%）が一致。** 不一致 10 件は面積の 52〜75% だけが 1 郡に入る境界上の parish が大半で、Fumina North（地図だけで決めた）と Poowong（0.94）が残る。
   - 層の外周と Vicmap の parish の和集合は IoU 0.99987、郡どうしの重なりは無い。
   - 一覧と地図が食い違って外していた 217 parish では、層は 192 件で一覧の側に立った。食い違いの多くは Commons の地図の側の誤りだった（Gippsland で系統的）。

## 3. 調書（`AUS-vic-counties-1849.json`、生成器は `vic-counties.mjs`）
- 37 郡。各郡は 1 つの多角形（`VIC-CTY-<郡名>`）。記事の infobox の布告日（1849-01-10・1853-06-22・1869-07-09・1870-01-14・1871-02-24）から 1901-01-01 まで。年しか無い 1871 年の 10 郡は年精度。
- 郡の記事に、布告後の境界変更は 1853 年の再告示（誤植の訂正と「New South Wales」の置き換え）以外に記録が無いので、今日の線を布告日から描く（history-coverage.md §2）。
- 布告前の各郡の土地は、布告日ごとに `unresolved`（`stated-otherwise`、一覧と各郡の記事を `searched` に）。Gippsland は 1840 年代の案の郡が 1860 年代半ばに置き換わった別の区分。
- 部品は `au-cadastre` の VIC の層。1 回の上限を超える層に備えて、ページ単位の読み込み（`page`）は残した。
  キャッシュも固定した SHA-256 に照らすようにした（再固定中に書いたキャッシュを、後から黙って受け入れない）。
- 出典は `js/reference-data.js` の 1 行（提供元・URL・取得日・ライセンス記載なし）と、組み立て器の upstream 1 件。申し立てがあれば、この層の行だけを外せる。

## 4. 消したもの
- Vicmap Admin の parish を部品にする版（郡を parish の和集合にし、線を `approximate` と注記し、217 parish を外していた）は、この層に置き換えた。
  parish の層と所属表は、層を検証する独立の読みとして残す（`vic-parish-county.json` の `check` と検査 `tests/hist-region-sasia-l1-checks.test.mjs`）。
