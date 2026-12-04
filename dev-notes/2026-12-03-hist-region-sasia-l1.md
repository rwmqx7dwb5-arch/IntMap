---
title: 植民地期オーストラリアの第 1 層を郡で復元する——NSW の郡 141 と Tasmania の郡 18
date: 2026-12-03
perf-growth: dist.total, dist.data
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
    1804 年の Buckinghamshire・Cornwall は別の区分。[州立図書館収蔵の命令](https://acms.sl.nsw.gov.au/_transcript/2015/D36393/a1492.html) は南緯 42 度を境にし、
    [州法の沿革](https://www.legislation.tas.gov.au/lt/historicalnotes) は両管轄の行政統合を 1812-07-01 とする。
  - 西部 7 郡の表示は、測量総監の 1859 年地図に 7 郡の名前と輪郭がそろった翌年の 1860 年から。1870 年の同時代資料は 18 郡全部を実名で列挙する。
    [オーストラリア国立博物館所蔵の地図](https://digital-classroom.nma.gov.au/images/map-tasmania-james-sprent-1859)
  - 1858 年の Hull は 14 郡と数える。1839-11-22 の王領地売却公告の転記は River Nive の 385・386 番地を Lincoln 郡と記す。
    その時点で Lincoln の名が使われたことは確認できる。西部の郡名が実際に使われ始めた時期と、後年の郡境の成立時期は資料の上で区別した。
  - 1860 年以前の西部 7 郡の範囲と、Bass 海峡に浮かぶ Flinders・King Island の地籍区分の成立時期と範囲は `unresolved` に記録した。
    [1891〜1900 年の土地売却台帳](https://www.parliament.tas.gov.au/__data/assets/pdf_file/0023/21974/1901pp47.pdf#page=21) は両島を郡と同じ欄に載せる。
- 地域 `sasia-oceania` を `RECON_REGIONS` に足した（地域分割の branch の上に積んでいる）。束は `data/hist-admin-recon-sasia-oceania.js`。
- 出典は `js/reference-data.js` に出版者別の 2 行と、`GOVERNANCE` の上流 2 件。各記録の sources に層の URL と取得日を持たせた。
  申し立てがあれば、その層の行だけを外せる。
- `docs/HIST-RECONSTRUCTION.md` の部品集合の表に 1 行足した。検査は `tests/hist-region-sasia-l1-checks.test.mjs`。

### 配信サイズ

- 詳細境界の配信セットは main の 795,282,617 バイトから 840,719,258 バイトへ増えた。今回復元した NSW・Tasmania の全159郡に、測量局の線を近接表示で読める詳細データを収録した。該当する234チャンクは45,389,757バイト。詳細線の読み込みはズーム8以上。既存の歴史区分を東アジアへ分けた部分は断片を合計しても2,616バイト減り、その他の束の断片量は同じ。

地域別の2束にも、日付の範囲・典拠・位置精度の限界・各行の形式検査を記録した。再計測では既存のデータ来歴台帳の免除件数は増えていない。

CI の依存監査は DOMPurify 3.4.18 に GHSA-hrxw-jjj6-2g2j を検出した。公式の修正を含む3.5.1を lock に反映し、配信・開発の両監査と lock の依存範囲を確認した。

## 2. 地域束で年と場所を名指して読んだもの（`hist-fidelity.mjs --year Y --in 140,-44,154,-28`）

地域束は 152 行から 159 行になった。
- **1850** は 65 郡（NSW 54、Tasmania 11）。Tasmania の東部・中部の 11 郡が出る。
- **1860** は 72 郡（NSW 54、Tasmania 18）。Tasmania の西部 7 郡が加わる。
- **1886・1900** は 156 郡（NSW 138、Tasmania 18）。
- Tasmania 政体内の現行地籍陸地を分母とし、計器と同じ 0.25 度の格子で旧束と比較すると、1850 年は 57.16% のまま、1860 年は 57.16% → 95.60%、1886・1900 年は 56.05% → 95.49%。被覆の増加は各年約 25,842 km²。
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

## main 取り込み後に確認した共有境界

- main のトルコ復元189行を引き継いだ。最上位3,536行・東アジア129行・南アジアとオセアニア159行の詳図全3,824行を照合し、既存の公開座標を再利用した。海岸線の印は17束137,084本。
- 履歴の二重線検査で1900年のCShapesが5,935 km増えた。国境の両側を各輪郭で計数する。うち約5,806 kmは海岸から25 kmを超える植民地境で、ニューサウスウェールズの測量郡界と位置が異なる。1850年の増分487 kmは、通常表示と異なる過去側の全域図を計測した結果だった。
- 外周照合の資料は [Geoscience Australia の州境](https://services.ga.gov.au/gis/rest/services/AustraliasLandBorders/MapServer/2)。[Queensland測量法](https://www.legislation.qld.gov.au/view/whole/html/inforce/current/act-1982-054)・[NSW–SA 判決原文](https://www.hcourt.gov.au/sites/default/files/eresources/1914/UKPCHCA/1.pdf#page=19)・[NSW–Victoria の判定資料](https://www.land.vic.gov.au/__data/assets/pdf_file/0041/498938/NSW-VIC_Border_Determination.pdf#page=7)で確認した。現行州境は同じ外周を同定するために使い、過去の河道を描く供給元にはしない。
- 1900 年の豪州4植民地と郡の同一条件で再測定し、検査が二重線と判定する区間は 5,934.715 km から 0 km になった。両植民地に同一の辺が描かれる区間は、その時代の線と照合済みの郡外周だけを比較する。計器は確認済みの外周の端から先にある近接線を除外し、郡内線を描画に残す。精密境界アーカイブは公開URLから同じハッシュを再取得した。
- 照合資料の4,931座標を差分符号化した。復号した全座標の一致を確認し、遅延読込モジュールは素のファイルで108,015 Bから23,158 B、gzipで32,243 Bから16,995 Bへ減った。
