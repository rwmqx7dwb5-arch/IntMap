---
title: signal の無い fetch 111 件すべてに期限を与え、「増えなければ緑」の台帳を 0 件の門に替えた
date: 2026-12-03
newsen: Layers, panels and Atlas lookups no longer hang forever when an upstream server stops answering; they report that the source could not be reached.
newsjp: 上流のサーバーが応答しなくなっても、レイヤー・パネル・Atlas の照会が止まったままにならず、取得できなかったと示すようになりました。
---

〈依頼〉利用者に見える欠陥を「増えなければ緑」で免責している台帳をなくし、欠陥そのものを直す。

## 0. 測った
`scripts/fetch-deadlines.mjs`: signal を持たない大域 `fetch()` が 54 ファイルに 111 件（台帳 `tests/fetch-deadline-baseline.json`）。応答しなくなった上流に対して、これらは永久に終わらない（行が in-flight のまま・ダッシュのまま・Atlas のターンが返らない）。

## 1. 直し方
- 原則は既存の `js/fetch-deadline.js` の `readWithin` / `jsonWithin` と、ホストごとの時計 `js/proxy-fetch.js` の `clockFor`。大きなファイル・長い応答は `idle`（相手が黙っている長さで切る。主スレッドが固まった時間は数えない）。呼び出し元の signal（Stop・後続のターン）は連結して置き換えない。
- Response をそのまま渡す読み（タイル・ストリーム・status だけを見るプローブ）は `signal` を与えた。ms は `clockFor` から。
- **IntMap 自身の Edge Function の時計を `clockFor` に 1 行足した**: 中継の行が無い `${SUPABASE_URL}/functions/v1/<fn>` は、ゲートウェイが応答開始を待つ上限 150 s（正本はサーバ側 `supabase/functions/_shared/ai-provider.js` の `EDGE_RESPONSE_START_MS`）＋往復分。`tests/fetch-deadline-layer-checks.test.mjs` ⑦ が両ファイルを読んで値の一致を照合する。アカウント削除に書かれていた 150000 はこれに置き換えた（二重の正本を消した）。
- 衛星 worker: `src/sat-worker-client.js` が `fetchMs` を worker に渡していなかったので、worker 側の期限は効いていなかった。渡すようにし、届く前は worker 内で `clockFor` を使う。
- 新しい定数は 2 つだけ（`js/ai-core.js` の `MODELS_CLOCK_MS`＝サーバの 15 s × 3 社＋往復、`js/client-error-report.js` の `SEND_DEADLINE_MS`＝受け側の 3 s × 3＋往復）。どちらも観測・失効条件・正本をコメントに書いた。
- 期限を与えたことで本体の読みも期限の内側に入ったものがある（以前はヘッダの到着でタイマーを解除していた: mghydro・time-borders・WorldPop）。

## 2. 窓口
`window.IntMapFetchWithin` の読み手が 3 → 7: space-bodies・cesium-vector-tiles・river-course・vs30-mask は node のテストが classic script として評価するため import を書けず、`js/app-body.js` が配る窓口から読みと時計を受け取る。

## 3. 門
台帳を消し、`check:static` の `fetch-deadline` 規則は signal の無い fetch が 1 件でもあれば行番号つきで赤になる。`--update` は無い。`tests/generated-file-merge-driver-checks.test.mjs` の「合算で解く台帳」の見本は `tests/z-layers-baseline.json` に替えた。

## 4. テスト
偽 fetch が `{ok, json}` だけを返していたテスト群に `text` を足し、`readWithin` の形を数える正規表現を新しい綴りに合わせた（守っている事実は同じ）。
