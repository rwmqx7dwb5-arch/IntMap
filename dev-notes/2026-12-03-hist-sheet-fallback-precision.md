---
title: 年別の枚を GitHub から直接読む予備経路の線も概略の破線で描く（本番 1750 年で 76 本が実線だった）
date: 2026-12-03
internal: 2026-12-02 の変更（概略の破線）が予備経路で効いていなかった分の修正で、読者に見える変化は同じ記録の線種がそろうことだけ
---

本番検証（2026-12-03・build b00a5ca1）で、1750 年を直接開いたとき、年別の枚の線 76 本が実線で描かれた。束が届く前に
`js/time-borders.js` `fetchFC` が historical-basemaps の `world_<年>.geojson` を GitHub（または `IntMapCache` の `hb_<年>`）から読む
予備経路で、その地物の環はどの束にも属さず、`js/hist-courses.js` は環の出所（`ringOrigin`）でしか記録を判定していなかった。

- `fetchFC` の予備経路の地物に、束から作る枚の行と同じ `_rec:'sheet'` を付ける（`_asSheet`）。
- `RECORD_PRECISION` に記録ごとの `rec`（地物の `_rec`）を持たせ、環の出所が分からないときは地物の `_rec` で記録を引く。
- 検査: `tests/hist-line-precision-checks.test.mjs` に 1 本（束に属さない環でも `_rec:'sheet'` なら概略、記録の無い地物は従来どおり）。
