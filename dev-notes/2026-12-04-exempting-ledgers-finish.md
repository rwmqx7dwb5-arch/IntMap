---
title: 本番検証で見つかった 2 件を直した——ツール一覧のアイコンが SVG の文字列で出た／ドイツの警報の読みが 6 秒で切られていた
date: 2026-12-04
newsen: The volcanic-ash and aftershock tools show their icons again, and German weather warnings load even when the German Weather Service answers slowly.
newsjp: 火山灰と余震予測のツールのアイコンが正しく表示され、ドイツ気象局の応答が遅いときもドイツの警報が読み込まれるようになりました。
---

〈依頼〉台帳を消した 3 本（fetch の期限・出力判定・携帯の滑らかさの門）の本番検証で、利用者に見える欠陥が 2 件見つかった。どちらもこの作業の変更が原因。

## 1. ツール一覧のアイコンが文字列で出た（出力判定の修正の退行）
More tools の「Volcanic ash — if it erupted now」「Aftershock forecast」の 2 行だけ、アイコンが `<svg …` という文字列で表示され行の外にはみ出していた。一覧はアイコンを `IntMapSafe.markup` で描き（文字列はエスケープ）、この 2 行だけ `get ic(){ return String(icon(…)); }` とアイコンの markup オブジェクトを文字列に戻していた。`String()` を外し、他の行と同じく markup のまま渡す。

## 2. ドイツの警報（DWD）が 6 秒で切られていた（fetch の期限の副作用）
期限の無かった `fetch(DWD_WFS)` を `readWithin(DWD_WFS, clockFor(DWD_WFS), …, {idle:true})` にしたが、DWD の geoserver は WFS の答えを作ってから最初の 1 バイトを送る。本番で 110 秒の間に 25 回中 12 回が既定の 6 秒で status 0 で切られ、同じ URL を直接測ると最初の 1 バイトまで 12〜16 秒・全体 16〜21 秒（905 kB）だった。ホストごとの時計の表（`js/proxy-fetch.js` の `directMsFor`）に DWD の行を足した（30 秒。観測・失効条件・正本をコメントに書いた）。

## 検査
`tests/exempting-ledgers-finish-checks.test.mjs`: ① ツール一覧のどの行もアイコンを文字列に戻さない ② DWD の時計が観測した最初の 1 バイトより長い。どちらも修正を外すと赤になることを確かめた。
