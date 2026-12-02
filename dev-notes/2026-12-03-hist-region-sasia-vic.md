---
title: 植民地期 Victoria の郡 37 を parish の和集合で描いた——所属は郡の記事の一覧と 1876 年の郡の地図で決め、線は「概略」と明示
date: 2026-12-03
---

〈依頼〉`hist-region-sasia` の 2 本目。植民地期オーストラリアの第 1 層（郡）のうち Victoria（NSW と Tasmania は前の PR）。
利用者の方針（2026-12-03）: 「精度が足りない」を描かない理由にしない。所属が確かな部分で郡を描き、粗い所は概略と示し、決まらない少数だけを外す。

## 1. 典拠を探した結果
- DataVic と Vicmap Admin（REST）に**郡の層は無い**。parish の多角形（2,004、CC BY 4.0）はある。
- parish→郡の参照表（Vicmap Reference の parish 表）は datashare の注文フォームからしか取れず、メールアドレスの入力が要る。外部への送信なので使っていない（利用者に確認中）。
- OpenStreetMap にも OpenHistoricalMap にも、Victoria の county の relation は無かった（2026-12-03、Overpass）。
- Wikimedia Commons にあるのは画像だけ。「Victoria cadastral divisions.png」（1876 年の NLA の地図 nla.map-f285-1 に基づく）と 1877 年の地図（パブリックドメイン）。

## 2. 所属の決め方（`scripts/histrecon/sasia-oceania/vic/`、結果は `vic-parish-county.json`）
1. 37 郡の記事が挙げる parish 1,985 件を、Vicmap の parish 名に結ぶ（綴りの差は Levenshtein 2 以内で一意のものだけ）。
   2 つの郡に載るものが 47、どこにも無いものが 75 あった。
2. 郡の地図を Vicmap の州の外周に合わせた。正距円筒の 4 パラメータで IoU 0.947。郡の地の色 (255,255,207) の連結成分を郡ごとに分け、
   各 parish の内部の標本点がどの郡に落ちるかを数えた。
3. **一覧と地図が一致する parish は割り当てる**。一覧に無いか 2 郡に載る parish は、地図で 90% 以上が 1 郡に落ちるときだけ割り当てる。残り 217 は外す。
   - 一覧と地図の一致率は、両方にある 1,844 件のうち 90%。
   - 割り当てたのは 1,787。外した 217 は約 22,600 km²（Victoria の約 1 割）で、郡境の上と Gippsland（1840 年代の案の郡が 1860 年代に置き換わった所）に多い。
4. 郡ごとの和集合の面積と記事の面積の比は、0.55（Dargo）〜1.02。Gippsland 以外はおおむね 0.84〜1.02。

## 3. 調書（`AUS-vic-counties-1849.json`、生成器は `vic-counties.mjs`）
- 37 郡。各郡は記事の infobox の布告日（1849-01-10・1853-06-22・1869-07-09・1870-01-14・1871-02-24）から 1901-01-01 まで。年しか無い 1871 年の 10 郡は年精度。
- **全 span が `line: {certainty: 'approximate'}`**。郡境が parish を横切る所は parish の縁へ動いており、所属の決まらない parish は外してある。
  出所カードと Atlas（`approximateOutline`）はそう述べる。
- 外した 217 parish と、布告前の各郡の土地は `unresolved` に置いた。精度の引き上げは線の精度の作業として続ける（parish→郡の完全な表が入れば、外した分も描ける）。
- 部品は `au-cadastre` の VIC の層。2,004 件が 1 回の上限 2,000 を超えるので、層に `page` を持たせてページ単位で読むようにした。出典は層ごとの行・upstream・fingerprint。
