---
title: Atlas GIS の照会と結合・保存で取得状況、列の意味、時刻を保つ
date: 2026-12-05
newsen: Atlas queries report partial or stale GIS inputs. GIS joins and project files preserve column units and quantity, and time windows use declared time zones.
newsjp: Atlas の照会に GIS データの取得範囲と版を表示し、GIS の結合・保存で列の単位と数量を保持します。時刻の絞り込みは宣言されたタイムゾーンを使います。
---

取得した 2 行の処理完了を元データ全体の取得完了と混同していた。照会は処理、取得、版の状態を個別に返す。属性のみの照会は形状を展開せず、空間照会は退避済みチャンクを読める。

結合の同名列には各入力の単位・数量を対応付ける。プロジェクトを開き直しても出典・上流から継承した宣言を保持する。安全整数の範囲外の識別子は丸めず、地域時刻と絶対時点は宣言されたタイムゾーンで区別する。

照会の公開実行、結合から新しいレジストリへの保存・復元、時刻窓と夏時間の境界を回帰検査した。
