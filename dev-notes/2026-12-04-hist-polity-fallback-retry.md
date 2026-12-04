---
title: CShapes を読み直して同じ日付の歴史国境を表示する
date: 2026-12-04
newsen: Chronos retries missing CShapes data while showing the historical snapshot for the selected date.
newsjp: Chronos は選んだ日付の代替地図を表示しながら、取得できなかった CShapes を読み直します。
---

ブロークンヒルの1900年6月15日を本番の Chronos で開くと、CShapes の索引要求が中断した後に1900年版の Aourednik 地図が表示された。南オーストラリアとニューサウスウェールズの代替線は当時の CShapes の政体識別子を持たず、実測した5地点で OpenFreeMap の現代州境が隣に残った。実在の Menindee–Yancowinna 郡境は別の位置にあった。索引要求が中断した理由は今回の観測では確定していない。

CShapes の索引を開けない場合と、索引からその日の地物を読めない場合の両方で、代替地図に不足ソースの識別子を返す。Chronos の既存の再試行が同じ日付を読み直し、取得できた CShapes の地物へ置き換える。初回失敗の2経路と同日の自動復旧を、通常の表示入口で回帰検査した。
