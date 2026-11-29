---
title: Atlas の原図復元と歴史期間を出典・観測で確かめる
date: 2026-11-29
newsen: Atlas keeps source-map versions and reconstruction progress across reloads, reports gaps in legend and positional checks, and distinguishes catalogue date ranges from observed dates.
newsjp: Atlas は再読み込み後も原図の版と復元の途中経過を保持し、凡例・位置の未確認範囲と、カタログ上の期間・観測日を区別します。
---

## 原図と位置

空行の後に二つの区分がある凡例を、先頭の二区分だけで完全と判定できた。
100×100の別の原図では中央の検証3点で誤差0 m、未検証の周縁では約3.45 kmだった。
空行をまたいだ区分と上流の本文切断を判定に含め、地物の有無、原図上の画素の残り方、参照図との比較を区別した。
自動留保は原図の中央と周縁を使い、変換方式の選択は対応点の交差検証、最終測定は別の地点で行う。

## 復元の再開

元バイトを SHA-256 で固定してブラウザに保存する。確認済み凡例、基準点、抽出状況は版とページに結び付ける。
登録済み成果は地物本体のハッシュを確認して再登録できる。配信元を止めて、原図を読んだあとと書き出し直前の再読み込みを検査する。
新しい保存先を端末保存の台帳とプライバシー本文に反映した。

## 歴史検索

西暦50年が1950年となり、存在しない日付が繰り上がった。25年の依頼に2日間が交差するだけで全期間を覆うと判定していた。
年月日を UTC で照合し、検索の交差、公称範囲、期間内・端点・各年の観測を分ける。
[ECMAScript の年の解釈](https://tc39.es/ecma262/multipage/numbers-and-dates.html#sec-makefullyear)・[OGC の期間による検索](https://docs.ogc.org/is/17-069r3/17-069r3.html#_parameter_datetime)
