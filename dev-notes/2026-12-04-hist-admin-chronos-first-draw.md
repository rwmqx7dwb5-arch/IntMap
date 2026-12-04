---
title: Chronos の初回移動で歴史の県境と県名を描画する
date: 2026-12-04
newsen: Chronos recovers from a temporary interruption when loading historical subdivisions or handing them to the map, without needing the reader to select the date again.
newsjp: Chronos で歴史の県境や県名の取得・描画が一時的に途切れても、日付を選び直さずに復旧する。
---

新規ブラウザーで現在から1957年7月1日に移動した際、県の形状が読み込まれてもアンカラ県とチャンクル県の境界線・県名が画面に届かない場合があった。履歴の一時的な取得失敗は、同じ日付を表示している間に再試行する。地図スタイルの準備中やソース書き込みに失敗した場合も、選択中の日付のデータを保持し、書き込みをやり直す。

県名・境界線・補完線の各ソースに地図がデータを受け付けた時点で、Chronos にその日付を報告する。読み込み中に日付を進めたり「現在」に戻ったりした場合は、古い日付の処理が地図を上書きしない。ベクトルタイルを受け取れない場合は、履歴束の境界線を表示する。
