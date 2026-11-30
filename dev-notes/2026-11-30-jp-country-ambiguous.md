---
title: 国をテーブルと地名辞典の 2 行で持つせいで「曖昧」と拒まれていた（日本・フランス・ドイツ・インド）を直した
date: 2026-11-30
newsen: Atlas can shade Japan, France, Germany and India again; each country is now recognised as one place instead of being refused as ambiguous.
newsjp: Atlas が日本・フランス・ドイツ・インドを再び塗れるようになりました。1 つの国を 2 つの場所と数えて「曖昧」と断っていた不具合を直しました。
---

〈依頼〉日本語 UI で `map.compose` の国（India・France・Germany・Japan）が `unplaced: ambiguous` になる。

## 0. 測った
実ブラウザ（dist・ネットワーク遮断なし）で `dispatch({type:'compose', items:[{name:'Japan',kind:'country',fill:true}]})`。候補は 2 行:
国テーブルの行（138.44E 36.14N・実 bbox・pop あり）と、地名辞典の country 行（138E 37N・bbox なし・pop 0）。どちらも `names:['Japan','日本']`。
`js/search-geocode.js` `localFuzzyPlaces` の最後の重複排除が「表示名 + 0.1° の升目」で行われ、2 行は別の場所になっていた。表示名は言語で変わる
（`nameEn` と UI 言語）ので、日本語 UI では名前も違い必ず分かれる。英語 UI でも点が 0.1° 以上離れる国（上記 4 国）は同じく分かれていた。
Brazil などが無事だったのは 2 行の点が同じ升目に落ちただけ。

## 1. 直した
同じ種別・名前集合が共有・点が先の行の extent 内（または種別のズームで FRAME_PAD_PX 以内）なら 1 つの地物として畳む。綴り・国名の一覧は無い。
同名の別の場所（Paris, Texas）は extent も点も違うので残る。

## 2. 検査
`tests/jp-country-ambiguous-checks.test.mjs`（修正前に赤・後に緑）と `tests/search-identity.spec.js`（新規 spec を足すと core の予算を超えるので既存へ）（日英 UI で 4 国が配置される）。
