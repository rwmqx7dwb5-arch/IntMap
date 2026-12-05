---
title: ポーランドの1975年改革で定めた49県の境界を復元する
date: 2026-12-05
newsen: Chronos draws the 49 Polish voivodeships established in June 1975, including the Warsaw exclave in Siedlce.
newsjp: Chronos に1975年6月の改革で成立したポーランドの49県を追加し、シェドルツェ県内にあったワルシャワ県の飛び地を表示します。
---

[1975年の改革法第91号](https://eli.gov.pl/api/acts/DU/1975/91/text.html) と [県別の市町村を定めた第92号令](https://eli.gov.pl/eli/DU/1975/92/ogl/pol) は6月1日に施行された。法令の49県名を、一つずつ地理座標付き公開図の区画と対応させた。図の画枠の経緯度と SVG の座標を結び、交差部分は元の図で最終的に見える区画を採用した。地理座標のある原図の作者は Lukasb1992、ベクトル化は Krzysztof Zajączkowski（Malyszkz）。この加工で得た県境も原図と同じ条件で公開する。[原図と利用条件](https://commons.wikimedia.org/wiki/File:Poland_(1975%E2%80%931991)_location_map.svg)

別の [Spallek・Nowakowski の地理データベースによる1975年図](https://kartografia.pwr.edu.pl/wp-content/uploads/2024/06/Spallek-Nowakowski-Historycznogeograficzna-baza-danych-dawnych-podzialow-administracyjnych.pdf#page=13) は、17都市による1点除外で位置合わせの RMS 0.87 km、最大1.48 km。そこへ公開図の県境を重ね、内側の線上の7,661地点から別図の県境色に最も近い画素までを測ると中央値0.70 km、95パーセンタイル2.09 kmだった。別図の1画素は約0.70 kmで、これは地籍の精度を保証する測定ではない。元図が持つ県境を国全体の縮尺で照合した。調査図にある1975年の範囲を適用し、後年の変更が確定するまで1976年以後への延長を保留した。

ザビェシュキは1975年にツェレスティヌフ自治体とともにワルシャワ県に入り、周りのコウビェルとオシェツクはシェドルツェ県に入った。元図の飛び地と周囲の穴を保ち、座標による点の照会で周囲と別の県に属することを確かめた。形状から求めた飛び地の面積は約5.26 km²。[地元の行政史](https://kulturamazowsze.pl/wp-content/uploads/2021/06/wiescc81-na-skraju-lasu.pdf#page=198)・[国立公文書館の境界変更記録](https://www.szukajwarchiwach.gov.pl/zespol/-/zespol/57718)

官報の施行日を境界線にも適用した。OpenHistoricalMap の旧ビャウィストク県と旧ルブリン県は年単位の終期のため1975年末まで残り、後継7県の登録を妨げていた。旧2県の終期と、ゴジュフ・シュチェチン・コシャリンの新県3件の開始を6月1日に修正した。関係する70件のタイル要求で確認したうち、166件の境界線・期間の組を元の開始・終了文字列で特定し、独立した用法を持つ共有線を巻き込まないようにした。1975年7月1日の台帳は約24.25%（159/648格子）から99.37%（644/648格子）。3県は照合済みのOpenHistoricalMap形状で、46県は原図の復元で描く。[官報第91号第2・53条](https://eli.gov.pl/api/acts/DU/1975/91/text.html)・[固定版の生成](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47434632845)
