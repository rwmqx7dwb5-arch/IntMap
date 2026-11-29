---
title: Atlas の経路が取得元・地図・書き出し・採点で同じ線を指す
date: 2026-11-29
newsen: Atlas can select published trips and route shapes from GTFS or GeoJSON, trace their sources, and export routes without joining across missing sections.
newsjp: Atlas が GTFS や GeoJSON から公表された便と走行形状を選び、出典を確認できます。取得できなかった区間は、地図や経路ファイルでも空いたままになります。
---

〈依頼〉 第1資料 §3 と第2資料 §1–3、§5 の地図採点・試験。公共交通と汎用 GIS の資料取得から、対象の選択、描画、書き出し、診断、採点まで。

## 1. 再現

- 未知の地点4つで通常の経路計算を実行。中央の乗車区間が欠落し、描画は2本だが、旧 GeoJSON は連結した1本、旧 GPX は1区間になった。未解決の必須経由地も計算へ渡す前に消えた。
- 内蔵の対象外という同じ応答でも、旧経路が残っていると検証は成功した。独立の画面範囲と線の総数だけで採点すると、欧州の経路課題で京都のバスが満点になった。
- Eurostar International の [公式 GTFS 保存版](https://transport-data-gouv-fr-resource-history-prod.cellar-c2.services.clever-cloud.com/82199/82199.20261129.062053.410680.zip) は、641,114 バイト、SHA-256 `d5688cddcf5fda8c64de0be7d7deec233ab72dc9db0b7194011367c6fec8c9a9`。最終更新 2026-11-29、Licence Ouverte 2.0。旧読み込みは先頭の `calendar_dates.txt` 9,978 行で終わった。[出典と利用条件](https://transport.data.gouv.fr/datasets/eurostar-gtfs-plan-de-transport-et-temps-reel)

## 2. 実装

- 一般 ZIP から GTFS Schedule を構造で見分け、運行日・便・路線・方向・停車順と共用の走行形状を扱う。一般 GIS も同じ地物の ID・属性・形状条件を照合する。取得版と登録したデータセットの参照を持つので、表示だけが失敗した場合は同じ版で描画を試せる。
- 内蔵探索も時刻・乗降とともに順序つきの必須経由停留所を読む。形状は便が参照する原データから乗車区間を切り出す。GTFS の `shape_dist_traveled` がない資料では停留所を走行順に対応づける。公式保存版ではロッテルダム中央駅の代表点と走行線の差が約123 m あり、駅座標そのものが線上にあるという前提では地物を落とす。
- ルクセンブルクの同じ14日窓で、形状を時刻表本体に含めると圧縮後244 KBから6.60 MBになった。座標と描画時に使う便 ID・停留所の位置対応は、表示する便が参照する版付きファイルへ移した。オスロの同じ窓で、最終の時刻表本体は gzip 330,203 B（旧291,445 B）、形状パックは最大1,179,074 B、詳細パックは1,066,447 B。到達圏と時刻表専用の探索は本体だけを読む。
- 経路のセット ID、選択した代替の版と出典を地図の線から読み戻す。日程、内蔵範囲、通信、形状欠落、概略線を区別して Atlas に返す。書き出しは選択した代替を読み、GeoJSON と GPX の実座標を区間ごとに照合する。作図の経路は既存データセット上の地物を選んで描ける。
- `IntMapRouteExport.verifyGeometry` の共有呼び出しを追加。書き出しは経路セット自身が保持するメタデータを使うため、`IntMapRouteStore` の参照を1か所削除。取得後の登録を確認する処理と作図の既存データセット選択に `IntMapData` の読み取りを1か所ずつ追加。経路カードと作図の出典リンクを `IntMapSafe.url` で検査する読み取りを追加。

## 3. 検証

公式 GTFS の 2026-11-29 のパリ北発アムステルダム中央行きは13件すべてが形状 5815 を参照した。6停車を順に含む公表線の1,004座標が原本と全点一致した。同じ ZIP のパリ北発ロンドン行き17件はすべて形状IDが空で、停車順は読め、公表形状指定の探索は候補なしを返した。測定対象は保存版の定期ダイヤと読み込み器の出力。

評価では一つの表示地物の有向両端・交通手段・出典と代表通過点を照合する。公式 GeoJSON 由来の同じ線は通過し、同じ端点に直線を引くと中間地点で落ちることを確認した。未知ケースでは、過去の表示、破損した座標・版、形状のない便、日付変更線、妥当な簡略化、必須経由地、取得後の描画のやり直し、区間をつないだ旧形式を拒む読み戻しも試験した。

PR の最初のビルドで、取得対象の照合、経路カードと書き出し、描画元の確認を含む起動時の配信量が gzip 10,392 B、Brotli 8,182 B 増えた。起動時のモジュール数とリクエスト数は同じ。遅延読み込みの gzip は43,094 B増えた。配信したコードを [CI のビルド成果物](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/46264763330/artifacts/15311354319) で計測し、許容幅を超えた9項目にその計測値を記録した。GTFS 専用の読込器は対応する ZIP を開いた時点で読み込む。

原図保存の変更を取り込んだ [統合ビルド](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/46268523438/artifacts/15313750865) では、起動時の非圧縮配信量が4,980,865 B、遅延読み込みが16,358,881 Bだった。その後に統合された依頼単位の観測も取り込み、同じ基底までの二つのビルドレポートから観測側の増分（起動時1,438 B、遅延読み込み2,018 B）を足して天井を設定した。最終的な実行可能性と配信量は統合後の CI が検査する。

## 旧診断文の保全

経路探索で確認した範囲を正確に伝えるため、範囲外を推測した診断と別の交通手段への誘導を置き換えた。以下は実行時の辞書から移した旧表示の全訳。

### Atlas の公共交通経路なし

旧呼び出し元 `js/atlas-cap-routing.js`。

| 言語 | 旧表示 |
|---|---|
| en | No public-transit route here — the area may have no open transit data yet. Try {icon:car} or {icon:walk} above. |
| jp | この区間の公共交通経路が見つかりません。上のボタンで車・徒歩をお試しください。 |
| de | Keine ÖPNV-Verbindung — oben {icon:car}/{icon:walk} versuchen. |
| es | Sin transporte — prueba {icon:car}/{icon:walk} arriba. |
| fr | Aucun itinéraire en transports en commun ici — la zone n'a peut-être pas encore de données ouvertes. Essayez {icon:car} ou {icon:walk} ci-dessus. |
| ko | 이곳에는 대중교통 경로가 없습니다 — 아직 공개 교통 데이터가 없는 지역일 수 있습니다. 위의 {icon:car} 또는 {icon:walk}를 이용해 보세요. |
| ru | Нет транзита — попробуйте {icon:car}/{icon:walk} выше. |
| zh | 此處沒有大眾運輸路線 — 該地區可能還沒有開放的運輸資料。請改用上方的 {icon:car} 或 {icon:walk}。 |
| zh-hans | 此处没有大众运输路线 — 该地区可能还没有开放的运输数据。请改用上方的 {icon:car} 或 {icon:walk}。 |

### 経路パネルの公共交通経路なし

旧呼び出し元 `js/routing-ui.js`。

| 言語 | 旧表示 |
|---|---|
| en | No public-transit route here — this area may have no open timetable data. |
| jp | この区間の公共交通経路がありません。公開時刻表データが未整備の可能性があります。 |
| de | Keine ÖPNV-Verbindung — evtl. keine offenen Fahrplandaten. |
| es | Sin transporte público — puede faltar horario abierto. |
| fr | Aucun itinéraire en transports en commun ici — cette zone n’a peut-être pas de données horaires ouvertes. |
| ko | 이 구간의 대중교통 경로가 없습니다 — 공개 시각표 데이터가 없는 지역일 수 있습니다. |
| ru | Нет транзита — возможно, нет открытых расписаний. |
| zh | 此區間沒有大眾運輸路線 — 該地區可能尚無公開時刻表資料。 |
| zh-hans | 此区间没有大众运输路线 — 该地区可能尚无公开时刻表数据。 |

### 車への切替ボタン

旧呼び出し元 `js/routing-ui.js`。

| 言語 | 旧表示 |
|---|---|
| en | Try driving |
| jp | 車で試す |
| de | Mit dem Auto |
| es | En coche |
| fr | Essayer en voiture |
| ko | 차로 시도 |
| ru | На авто |
| zh | 改用汽車 |
| zh-hans | 改用汽车 |

### 徒歩への切替ボタン

旧呼び出し元 `js/routing-ui.js`。

| 言語 | 旧表示 |
|---|---|
| en | Try walking |
| jp | 徒歩で試す |
| de | Zu Fuß |
| es | A pie |
| fr | Essayer à pied |
| ko | 도보로 시도 |
| ru | Пешком |
| zh | 改用步行 |
| zh-hans | 改用步行 |

### 地理ファイルの分析モジュールを読み込めなかった場合

旧呼び出し元は `js/map-ui.js`。資料の登録と描画が別々に進むため、登録失敗から描画済みと推定する表示を置き換えた。実行時辞書から移した旧表示の全訳は次のとおり。

| 言語 | 旧表示 |
|---|---|
| en | Added to the map, but the analysis module did not load — this file cannot be analysed |
| jp | 地図には追加しましたが、分析モジュールを読み込めなかったため、このファイルは分析に使えません |
| zh | 已加入地圖，但分析模組未載入——這個檔案無法進行分析 |
| zh-hans | 已加入地图，但分析模块未加载——这个文件无法进行分析 |

### 地理ファイルをデータパネルへ登録できなかった場合

旧呼び出し元は `js/map-ui.js`。実行時辞書から移した旧表示の全訳は次のとおり。

| 言語 | 旧表示 |
|---|---|
| en | Added to the map, but the data panel did not accept this file — it cannot be analysed |
| jp | 地図には追加しましたが、データパネルが受け付けなかったため、このファイルは分析に使えません |
| zh | 已加入地圖，但資料面板未接受這個檔案——它無法進行分析 |
| zh-hans | 已加入地图，但数据面板未接受这个文件——它无法进行分析 |
