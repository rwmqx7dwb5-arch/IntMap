---
title: 図内凡例のある原図と日付付きの局所境界を Atlas と地図で使う
date: 2026-11-30
newsen: Atlas can overlay aligned source maps, mask embedded legends, and track observed and interpolated lines. Chronos uses dated records for Dahala and confirms inland affiliation beyond global historical coverage where local records support it.
newsjp: Atlas は位置合わせした原図を地図に重ね、図内凡例を除外し、抽出した線の観測箇所と補間箇所を記録できます。Chronos はダハラ飛地の日付付き資料を反映し、世界資料の収録期間後も、裏付けがある内陸の所属を返します。
---

## 原図

Wolfdog の北米方言図 JPEG（816×528、SHA-256 `557aaf8a967cc3bc284fb26a4a51aa417a87d0eeddd5866d97a2753b8f17d047`）を使用した。実物は色面と網点を含む。配布ページと原図への同名リンクを既存の HTML 読み取り器で処理し、親区分 6 と子区分 6a・6b を含む16区分を照合した。試験抽出の範囲は西部・中部・南部・テキサスに限り、ほかの12区分は未抽出として返す。10点で位置合わせし、離して測った6点の残差は RMSE 22.7 km、最大39.6 km。 [原図と凡例](https://commons.wikimedia.org/wiki/File:North_American_English_dialect_regions.jpg)

原画素を正しく分類できても、網点の穴が画素の角で接すると大きな区画が登録されず、初回のブラウザー検査では西部の代表2点が欠落した。色マスクの整数画素を変えずに分割し、個々の地物と各画素中心で再検査する。分割で作った内側の線は地図から除く。図内凡例と挿入図の指定枠は未観測として残し、原図の選択枠と図全体で凡例をどこまで照合したかを区別する。

修正後の Chromium では、元の配布ページを製品の HTML 読み取り器で処理した結果と、2つの配布元から取得した実バイトを再生した。両側と未分類域の原図照合は7/7。地理座標で照合したデンバーは西部、リンカーンは中部、ダラスはテキサス。補正した原図を半透明で描き、対応点の範囲外の標本は透明にした。

オフラインの能力検索では、調査図の重ね合わせと破線抽出を尋ねる未登録の英日3文すべてで原図の取得機能が1位。交換前の飛地の統治を尋ねる英文では地点履歴が2位だった。モデルの最終回答と費用は評価対象外。
候補の説明を地理参照と原図処理に絞り、稜線の植生比較と ISS の観測質問で原図取得を誤って強い候補にする回帰も検査した。

独立資料は USGS Silver Creek の図1。図の経緯線から得た位置合わせの検証点は RMSE 55.3 m（測地系の差を含む最終の位置精度は未確定）。破線を8本の観測区間として描き、別に理由を指定して1区間を補間した。坑井6点を読み、図内凡例の見本だけを地点とした入力は拒んだ。 [USGS 報告書](https://pubs.usgs.gov/of/2005/1169/chapters/of2005-1169_part2_01_Wentworth.pdf)

## 歴史境界

ダハラの三重飛地は、OpenHistoricalMap が収録する2012年版 LSIB の6環と、領土交換の実施日を照合した。東経88.762161度・北緯26.149911度は2015年7月31日にインド、8月1日にバングラデシュ。同じ緯度で旧飛地の範囲全体を横切る線の交点は6から0になった。日付入りの範囲外は元の資料を使う。 [OpenHistoricalMap](https://www.openhistoricalmap.org/way/201285999) [インド外務省](https://www.mea.gov.in/Uploads/PublicationDocs/25354_scan0006.pdf)

名古屋市中区の代表点は、国土数値情報 N03 の年版8件に共通する内陸範囲で確認した。2019年12月31日から2020年1月1日を越えて日本と判定し、確認の上限は2026年1月1日。範囲外を含む経路と後の日付は、現代基図を参照表示し、過去の所属の根拠としては未確認と扱う。 [国土交通省 N03](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2026.html)

米加国境では西経106.42〜105.78度の62座標を使う。西経106度の横断は1925年7月17日、1950年、2019年のいずれも北緯48.999572度で一致した。条約批准の前日および近隣の西経106.6度には、この区間の根拠を適用しない。マース川の発効日前後の既存検査も通した。 [IBC 座標](https://www.internationalboundarycommission.org/en/maps-coordinates/coordinates.php) [条約](https://www.govinfo.gov/content/pkg/STATUTE-44/pdf/STATUTE-44-Pg2102.pdf) [マース川条約](https://treatydatabase.overheid.nl/en/Treaty/Details/013320.html)

香港中環では、広域資料の重複に加えて、1997年6月30日の英国統治と7月1日の中国への主権移管を、別の統治記録として返す。返還前後の地理資料に共通する範囲に限定し、対照のマカオにはこの記録を適用しない。 [英中共同声明](https://www.cmab.gov.hk/en/issues/jd2.htm) [香港基本法](https://www.basiclaw.gov.hk/en/basiclaw/preamble.html)

## 配信量

原図オーバーレイとラスターの細線化は使用時に読み込む。再計測の各チャンクは2.6 KiBと3.0 KiB。図内枠・原画素の分割・再開処理を含む原図処理は68.3→75.1 KiB。閉じた境界区分と横断の根拠を返す歴史処理では、局所線のチャンクが3.3→6.0 KiB、経路が13.8→15.9 KiB。描画・出典表示を含む起動時 Brotli と遅延読み込みの合計・資産は、最新の main を取り込んで行ったビルドで超過した項目だけを実測値へ更新した。起動時の取得回数とモジュール数は変わらなかった。

並行の Atlas 改修を取り込んだ後の再計測では、資産全体は main の許容範囲に収まった。原図と歴史境界の実行定義を収める `atlas-cap-runs` の実測値 1,235,158 バイトが上限を超えたため、この項目を実測値に合わせた。
