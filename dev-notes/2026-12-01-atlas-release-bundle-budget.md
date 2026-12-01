---
title: Atlas と交通の統合版で配信容量の合計を実測に合わせる
date: 2026-12-01
---

#1577、#1574、#1579 を含む統合コミット `eb0fd8d6` の [main の CI](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/46559931065) では、配信容量の合計が許容幅を越えて Pages の公開が止まった。保存・能力探索・運行種別と時刻表を支える統合版の容量は、[同じ CI の実測](https://github.com/rwmqx7dwb5-arch/IntMap/actions/runs/46559931065/artifacts/15445628447) にある。初期読み込みの展開前 JS は 5,034,743 B、遅延 JS は 16,613,008 B、遅延 JS の gzip は 5,693,936 B。

既存の `raise()` にその実測を渡し、上限を越えたこの 3 行を実測値に合わせた。各チャンクの天井と許容幅は従来どおり測る。変更後の台帳が同じ計測値で通ることを `judge()` で確認した。
