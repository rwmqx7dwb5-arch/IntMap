---
title: 植民地期オーストラリアの第 1 層を郡で描いた——NSW の郡 141（1829〜1900）と Tasmania の郡 11（1836〜1900）
date: 2026-12-03
---

〈依頼〉南アジア・東南アジア・オセアニアの第 1 層の歴史行政区分を全時代について埋める（地域分担 `hist-region-sasia`）。地域の穴を面積で測ると、
最大はオーストラリアの 1800〜1900 年（測定年ごとに約 770 万 km² が無区分）だった。

## 0. 何を第 1 層とするか
- 時代地図は 1901 年より前の各植民地を**それ自体が政体**として描く（OHM「Colony of New South Wales」1788〜1885、CShapes「New South Wales」ほか 1886〜1900。
  `node scripts/hist-fidelity.mjs --year 1886 --in 112,-44,154,-10` で確認）。植民地を区分として重ねて描いても、区分を足したことにはならない。
- 植民地の第 1 層は**郡**とする。植民地期の国勢調査は郡で集計しており、NSW の 141 郡は 1884 年に全土を覆った。

## 1. 変えたもの
- `scripts/histrecon/atoms/au-cadastre.mjs`: 新しい部品の集合 `au-cadastre@2026-12-02`。各州の測量局が今日公開している地籍区分で、植民地ごとに `group` を分ける。
  1 つの国（AUS）が同じ時点に使える部品の集合は 1 つ（`sameLandClaims`）なので、植民地ごとに別の集合にせず 1 つにまとめた。
  ArcGIS の配信には commit が無いので、読んだ集合（id・名前・1e-7° に丸めた座標・内容順）の SHA-256 を層ごとに固定し、違う答えは拒む。
  - NSW Spatial Services の County（141）: CC BY 4.0、© State of New South Wales、2026-12-02 に取得。
  - the LIST の ASSIST Land Districts（20 = 郡 18 と同じ名前・同じ境界、ほかに Flinders・King）: CC BY 3.0 AU、© State of Tasmania、2026-12-03 に取得。
    同じ地区が島ごとに分かれた 78 の地物を、1 つの部品にまとめる。
- `scripts/histrecon/dossiers/sasia-oceania/AUS-nsw-counties-1829.json`（生成器は `scripts/histrecon/sasia-oceania/nsw-counties.mjs`）:
  - 19 郡は Government Order No.50（Sydney Gazette、1829-10-17）の日から描く。それ以外の郡は、設置年（Wikipedia の表、rev 1388384471）の年精度で描く。
  - 終わりは連邦成立（1901-01-01）。その日から州は AUS.json が描き、郡は第 2 層になる。
  - 設置前の土地は牧畜区・土地区の中にあり、その線を運ぶ部品が無いので、7 群を `unresolved` に置いた。
- `scripts/histrecon/dossiers/sasia-oceania/AUS-tas-counties-1836.json`（生成器は `tas-counties.mjs`）:
  - 1836-01-15 の Arthur 総督の布告（Hobart Town Courier）に載る東部・中部の 11 郡を、その日から 1901 年まで描く。
  - 西部 7 郡は「1850 年代」としか書かれておらず、日付が無い。Bass 海峡の 2 地区は郡ではない。どちらも `unresolved` にした。
- 地域 `sasia-oceania` を `RECON_REGIONS` に足した（地域分割の branch の上に積んでいる）。束は `data/hist-admin-recon-sasia-oceania.js`（152 行・0.63 MB）。
- 出典は `js/reference-data.js` に 1 行と、`GOVERNANCE` の上流 1 件。どちらも層ごとの出版者・ライセンスを述べ、各記録の sources に層の URL と取得日を持たせた。
  申し立てがあれば、その層の行だけを外せる。
- `docs/HIST-RECONSTRUCTION.md` の部品集合の表に 1 行足した。検査は `tests/hist-region-sasia-l1-checks.test.mjs`。

## 2. 年と場所を名指して読んだもの（`hist-fidelity.mjs --year Y --in 140,-44,154,-28`）
- **1850**: 65 郡（NSW 54、Tasmania 11）。1850 年までに設置された NSW の郡と、1836 年の Tasmania の郡だけが出る。
- **1886・1900**: 149 郡（NSW 138、Tasmania 11）。
- NSW の 3 郡（Buller・Cadell・Culgoa）は 1886〜1900 年に検査 3 で保留された。CShapes の植民地境界が粗く、22〜24% が隣の植民地にはみ出す。
  郡の線は正しいので、直すのは時代地図の線の側（国境の連続性の作業）。

- 被覆の変化（`hist-fidelity.mjs --gaps --from 1800`、オーストラリアの未被覆の陸地、百万 km²。前は 2026-12-02 の main）:
  1850 年 7.70→7.42、1886 年 7.69→6.86、1900 年 7.69→6.86。1800 年は 7.63 のまま（郡は 1829 年から）。

## 3. 描いていないもの
- **ACT・Jervis Bay**（1911/1915 年まで NSW の Murray・Cowley・St Vincent 郡の中）は NSW の層に無い。Lord Howe 島は郡に属さない。
- **Victoria**（郡 37）は DataVic に郡の層が無く、parish の参照表は注文フォームからしか取れない（メールアドレスが要る）。
  - Wikipedia の郡ごとの parish 一覧は不完全だった（2 郡に載る parish 47、どこにも無い parish 75、面積比 0.11〜1.18）。
  - 1876 年の地図に基づく Commons の郡の地図（1000 px）を Vicmap の parish の外周に合わせた（正距円筒で IoU 0.947）。parish の内部の点で所属を読むと、
    一覧との一致は 90%、所属が決まるのは 2,004 のうち 1,787。
  - 次の PR で描く。決まらない parish（約 22,600 km²、Gippsland に多い）だけを郡の形から外し、線は `approximate` と注記する。
- **Queensland** の今日の郡（322）は 1901-03-07 に定められたもので、植民地期の 109 郡とは別物。植民地期の区分は牧畜区（州の Herbarium の 15 区、日付なし）になる。
- **South Australia**（南部の郡と北部の「郡外」）、**Western Australia**（land district は Landgate の Personal Use のみ）、**Northern Territory** は未着手。
