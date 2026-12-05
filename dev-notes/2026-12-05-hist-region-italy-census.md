---
title: イタリアの20州を国勢調査原図と法定所属から復元する
date: 2026-12-05
---

[イタリア国家統計局の歴史県境原図](https://www.istat.it/notizia/confini-statistico-amministrativi-analisi-storica/)の1971年94県と1981年95県を、[官報の1971年国勢調査表](https://www.gazzettaufficiale.it/eli/gu/1973/03/30/83/so/0/sg/pdf#page=196)の所属で20州に集成した。1981年の追加であるオリスターノ県はサルデーニャ州内にあり、20州すべてで両年の輪郭が一致した。両年の原図を掲載用の座標変換で比較すると、陸域の合計は301,362.862 km²だった。州どうしの面積重複は計算誤差の範囲だった。原図と法定名簿のSHA-256を記録した。

原本の説明文は WGS84 UTM 32N とする一方、両版の座標参照ファイルは ED50 UTM 32N を示す。原本の作業履歴が指す [Istat 2008年の二つの座標系の公刊版](https://www.istat.it/notizia/confini-delle-unita-amministrative-a-fini-statistici-al-1-gennaio-2018-2/) と照合した。1971年の集成境界と2008年のED50版の差分面積は合計0.719 km²。1971年をWGS84と解釈した場合は2,510.091 km²に達した。ED50からWGS84への EPSG 1133 の変換では、2008年の両版で対応する側の線への離隔中央値が0.00008 mだった。集成境界の変換に同じ操作を使う。

1971年と1981年の確認期間に絞った。1951年版のトリエステには現在のイタリア側の形が入っており、1951年当時は自由地域であった。1971年のフリウリ＝ヴェネツィア・ジュリアではイタリアによる行政を収録する。自由地域の国際法上の地位と国境の確定は、別の国境資料の年代に従う。[フリウリ＝ヴェネツィア・ジュリア州の歴史資料](https://www.regionestoriafvg.eu/tematiche/tema/385/Territorio-Libero-di-Trieste)・[オージモ条約の国連登録](https://treaties.un.org/Pages/showDetails.aspx?objid=08000002800cda20)


1971年以降、マルモラーダをめぐってヴェネト州のロッカ・ピエートレとトレンティーノ＝アルト・アディジェ州のカナツェイの所属に争いがあった。1981年当時の統計局のベッルーノ県報告では対象を2.79 km²と記録し、ヴェネト側で集計している。一方、後世に復元された1971年・1981年の地理ファイルは、そのほとんどをトレンティーノ側に割り当てる。1991年の原本では係争地43として地名と範囲を独立に記録しており、その形は同年の調査区にある係争地と一致した。この範囲2.889 km²は両州への帰属表示を保留する。20州の配信候補は301,359.973 km²で、原図の99.9990%。1982年大統領令に基づく境界の認定と、その後も続いた統計上の取扱いを区別する。[1981年国勢調査・ベッルーノ県別表D](https://lipari.istat.it/digibib/Censimenti%20popolazione/censpop1981/IST0007175VOL2_Caratteristiche_strutturali_popolazione_e_abitazioni/fascicoli_provinciali/IST0004040CP1981_25BL.pdf#page=142)・[1991年の係争地原図](https://www.istat.it/notizia/confini-delle-unita-amministrative-a-fini-statistici-al-1-gennaio-2018-2/)・[憲法裁判所743/1988](https://www.cortecostituzionale.it/scheda-pronuncia/1988/743)
