---
title: エストニア共和国の1922年と1939年の県境を復元する
date: 2026-12-04
newsen: Chronos adds county boundaries for the interwar Republic of Estonia and the independently administered city of Tartu.
newsjp: Chronos に、戦間期エストニア共和国の県境と独立行政市タルトゥを追加します。
---

[エストニア国立公文書館の行政区分 GIS](https://geoportaal.maaruum.ee/est/ruumiandmed/haldus-ja-asustusjaotus/ajalooline-haldusjaotus-p827.html) の Maakond_1922 と Maakond_1938 を固定し、L-EST97 から WGS84 に変換した。1922年は [統計局の国勢調査と県別資料](https://stat.ee/sites/default/files/2020-08/Eesti_Vabariik_100_Statistiline_album.pdf#page=13) が示す版の11県を描く。1938年版の形状ではカルクシがヴィリャンディ県に含まれる。これは [大統領決定第88号](https://dea.digar.ee/article/AKriigiteataja/1938/10/14/3) が1939年4月1日に施行した変更に合う。適用範囲は施行日から [1940年6月17日のソ連による占領](https://riga.mfa.ee/timeline-of-estonian-latvian-relations/) の前までとした。

1938年の県法・市法は、首都と第一級市タルトゥを県行政から外す。国立公文書館の [タルトゥ市の1938年実測図](https://metadata.geoportaal.ee/geonetwork/srv/api/records/adbdfeeb-0d92-4e9a-b6fc-8e7a01e0523a) を、土地・空間開発庁がジオリファレンスした1:2,000図から行政界の線に沿ってデジタイズした。面積21.54 km²は[当時の公式統計の21.49 km²](https://www.digar.ee/arhiiv/ru/download/134576#page=3)との差が0.05 km²で、市境を外側のタルトゥ県から切り出した。出典が公開するエストニア語の区分名を保持する。[官報市法・県法](https://www.tallinn.ee/Riigi-Teataja-1938.-a-linnaseadus#page=1)・[エストニア議会のタルトゥ市域史](https://rito.riigikogu.ee/wordpress/wp-content/uploads/2016/06/Anni-Oja.pdf#page=3)

1939年の公式県レイヤーはタリンをハリュ県の輪郭に含め、同じ版の市町村レイヤーにあるタリンの形状も当時は独立していたノンメを含む。国勢調査資料によれば、ノンメのタリンへの編入はソ連占領後の1940年。1939年のハリュ県はタリンの施行境界を確定できるまで収録を保留した。[統計局の行政変遷の記述](https://www.stat.ee/sites/default/files/2020-08/Eesti%20rahvastik.%20Viis%20p%C3%B5lvkonda%20ja%20k%C3%BCmme%20loendust.pdf#page=71)

[固定版 a1e7fdbbb からのクラウド生成](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47397799749) で、1922年の11件と、1939年の9県およびタルトゥ市の計21件を受領した。最初の生成では1939年のペツェリ県が欠けた。上流のロシア・ソビエト連邦社会主義共和国の二つのレコードが1940年3月12日から県の範囲を覆い、重なりの前の346日も、短い境界切替の隙間を除く規則によって落ちた。全国が揃う史料はその全図を囲む矩形を上限とし、そこに収まり得ない所属不明の区分には全国史料の表示を委ねないようにした。[固定版 047eaf735 からの再生成](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/47413991688) でペツェリ県を含む22件を受領した。面積加重の1938年は既存4.18%、1939年6月は4.18%（5/119格子）から83.40%（99/119格子）、1922年6月は0%（0/119格子）から92.45%（110/119格子）。ペツェリ県を含める前の1939年は80.82%（96/119格子）だった。図の観測年に根拠がある期間を使い、1923年の被覆は同じ4.18%だった。

候補地図で国境・第一級行政区分・都市名の描画が日付に揃った後、1922年の11県名と1939年のタルトゥ県・市の個別のラベルを確認した。別の国境資料 CShapes が1940年の国境欄に示す日付と、外務省の占領日には違いがある。国境の記録は地方区分の記録とは別に確認する。
