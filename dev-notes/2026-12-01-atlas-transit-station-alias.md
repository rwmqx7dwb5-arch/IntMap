---
title: Atlas の駅別名から GTFS の公表線へ引き継ぐ
date: 2026-12-01
newsen: Atlas can carry a verified station alias with a leading descriptor through to the public timetable and its published route geometry.
newsjp: Atlas が照合済みの駅の別名に名称の前置きがある場合でも、公開時刻表の区間と公表線を読み取れます。
---

公開版で Atlas の Paris Gare du Nord → Amsterdam Centraal が渡した取得条件を 11 月 30 日の Eurostar 配布 ZIP に適用すると、出発駅が未照合になった。地名資料の別名は Bahnhof Paris-Nord、配布時刻表の駅名は Paris-Nord だった。

駅の代表点があり完全一致がない場合、取得済み別名の末尾にある複数語の公表名全体を候補とし、代表点の許容範囲内で一つの駅に絞れれば照合する。回帰では別の駅名の資料引き継ぎと公表線を読み、別駅の接尾語、語の途中の一致、代表点の距離超過、複数候補を検査する。
