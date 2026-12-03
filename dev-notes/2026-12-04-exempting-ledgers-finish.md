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

## 3. 携帯の滑らかさの門を「1 move あたりの主スレッドの仕事」に置き直した
runner（GPU 無し・SwiftShader、run 47146411395・5 rep）では指の 3 相がどれも 2.7〜4.7 fps、vsync 落ち 55〜100%、最悪 330〜700 ms で、busy>2 は壁時計とほぼ同じ（pan-touch 37.3 s / 36.6 s）。rep 間の揺れは小さいが、測っていたのはソフトウェア描画の速さで、この環境ではどんなアプリも fps の閾値に届かない。そこで判定する量を描画器に依らないものに替えた（正本 `scripts/smoothness-check.mjs` の `SMOOTHNESS`）。
- `mainMsPerMove` ≤ 10 ms: 1 move あたりのアプリの JS（touch 系の listener——MapLibre の入力処理を含む——、地図のカメラ・描画イベントの listener、`IntMapRuntime.frame` の仕事。入れ子は 1 回だけ数える）から、その中の強制レイアウトを引き、ジェスチャーの窓のスタイル計算＋レイアウトの全部（CDP の `RecalcStyleDuration`＋`LayoutDuration`）を足して、move 数で割る。10 ms は RAIL の「60 Hz の 1 フレームのうちページが使える分」（残り約 6 ms はブラウザの分）。
- `appMsP95PerMove` ≤ 16.7 ms: 1 move に掛かったアプリの JS の p95。1 move だけで 1 フレームを使い切らない。
- fps・vsync 落ち・最悪フレーム・タッチ→フレーム遅延は記録と印字だけにした。
- 計器: `scripts/trace-probe.js` の `S.app`（窓・move ごとの帰属）、`scripts/mobile-trace.mjs` の `endWindow`（指を離して 2 フレーム後に窓を閉じ、同じ瞬間に CDP を読む）。
- 原因の修正（続き）: `js/mobile-sheet.js` の浮きパネルの再走査は、属性が変わった要素だけを訊き直すようにした（要素の出入りのときだけ全部を訊き直す）。前回の帰属で 1 回のパンあたり約 1,045 回の `getComputedStyle` がこの走査から来ていた。
- **手元での測り直しは未実施。** 2026-12-04 02:00〜03:25 の間、build（学習された所要メモリ約 10.4 GB）が heavy-lock の待ち行列で空きメモリ 4.8〜10.4 GB に収まらず、20 分の受付期限切れを 2 回繰り返した。check:static も同じ理由で受付されなかった。前後比較と rep ごとの揺れは、build ができたときに測ってこの節に足す。合否は runner で測る（`gh workflow run mobile-smoothness.yml --ref <branch>`）。
