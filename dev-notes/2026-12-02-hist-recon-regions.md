---
title: 歴史地図の自作復元を地域ごとのファイルに分けた（東アジアを最初の地域に）——複数のセッションが別々の地域を同時に組めるように
date: 2026-12-02
internal: 復元の行は 1 行も変わらない。最上位のファイルにあった中国・朝鮮・モンゴル・台湾の行が地域のファイルへ移るだけで、地図の読み手は同じ規則で両方を読む
---

〈依頼〉 歴史区分の被覆を全世界・全時代で広げるため、地域ごとにセッションを分けて作業する（調整役のセッション経由の利用者の指示）。
最初に、復元の出力を地域ごとのファイルに分け、既存の読み手が同じ規則で読める形にする。

## 0. 測った

- `data/hist-admin-recon.js` は 18.7 MB・142 本の調書から 1 ファイル。全部を組むと 1 時間を超える（2026-12-02、このマシン）。
  地域ごとに別のセッションが調書を足すと、毎回全部を組み直し、同じ 18.7 MB と 1.2 MB の部品一覧（1 行の JSON）を全員が書き換えて衝突する。
- 読み手（`js/time-admin1.js`・`js/hist-bundles.js`・`scripts/build-hist-tiles.mjs`・`scripts/build-border-coast.mjs`・
  `scripts/build-border-detail.mjs`・`scripts/build-hist-admin-fill.mjs`）は `HIST_ADMIN_GAPS` を列挙して読む——記録の数を数えて
  読む所はあっても、復元のファイル名を名指して読む所は組み立て器と検査だけだった。

## 1. 直したこと

- `js/border-coast.js` に `RECON_REGIONS`（いまは `east-asia`）。地域ごとに `data/hist-admin-recon-<region>.js` の記録が
  `HIST_ADMIN_GAPS` に 1 つずつ並ぶ。`withheld` は地域の無い記録だけが持つ（調べたが決まらない土地は 1 ファイルに併せる）。
- `scripts/build-hist-admin-recon.mjs`: 調書は `dossiers/<region>/` も読む。`--region <region>`（`top-level`）で 1 地域だけを組み、
  その地域のファイル・部品一覧（`catalogue-lock-<region>.json`）・調べたが決まらない土地の分を書く。`--check` は全地域の調書と
  全ファイルを一緒に判定する（同じ土地・同じ日の二重主張は地域をまたいでも拒む／記録の鍵は全地域で一意／各行はその地域の調書の期間内）。
  出自の宣言（GOVERNANCE）は全地域で 1 つの記録として共有する。
- 中国（3 本）・北朝鮮・モンゴル・台湾の調書を `dossiers/east-asia/` へ移した。日本の明治の組み立て器は、既存の検査が最上位の
  ファイルの行（香川県・北海道庁）を読んでいるので、まだ最上位に残した。
- 正本 `docs/HIST-RECONSTRUCTION.md` §5、`docs/FILES.md`。

- 行の移動は測った: 移す前の 3,639 行 ＝ 最上位 3,510 行 ＋ east-asia 129 行。どの行も日付・単位・形が同じで、失われた行も増えた行も 0。
- 出自の台帳（`data/governance-ledger.json`）に東アジアのファイルが「まだ値で述べていない面」2 件（31 面）として増えた。
  最上位のファイルが既に台帳にある面と同じもの（同じ記録の同じ宣言を分けただけ）で、ファイルを分けた構造上、面は同じだけ増える。
  `--update` で記録した。最上位の面が述べられれば両方が同時に減る。

## 2. 検査

- `tests/hist-recon-regions-checks.test.mjs`: 地域ごとの記録の形、配置の規則（ディレクトリだけ／宣言だけ／同じ鍵の 2 本を拒む）を
  作った配置で評価、実際の配置が通ること。
- `npm run check:histrecon`（全地域の判定）。

## 3. 次の人へ

- 2026-12-02 18:52〜19:10 頃、`%TEMP%\intmap-worktrees` の下の多くの作業場と作業用フォルダの中身が消えた（原因不明。
  `git worktree prune --dry-run` が 100 以上を挙げた）。未コミットの変更は消える前提で、こまめに commit / push する。
