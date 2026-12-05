# IntMap — 文書の索引 (Which document owns which fact)

> **どれを読めばよいか・どれを直せばよいか**を1画面で決めるための表。
> 同じ事実が2か所にあると、片方だけが古くなる。だから**事実ごとに正本を1つ**決めてある。
>
> `npm run check:docs`（`scripts/doc-facts.mjs`）が、**この表に載っていない現行文書があれば落ちる**。
> 文書を足したら、同じコミットでここに1行足すこと。

---

## 恒久指示（毎回読む）

| 文書 | 対象読者 | 役割（＝ここが正本の事実） | いつ更新するか |
|---|---|---|---|
| [`../AGENTS.md`](../AGENTS.md) | 作業する人／AI | **どう働くか** — セッションの始め方、着手前の確認、変更の作法、ワークフロー、報告、**USB バックアップの頻度と手順**。⚠ **32,768 バイトの天井がある**（`npm run check:agents`） | 開発環境・Git 運用・CI/CD・deployment の前提が変わったとき |
| [`../CLAUDE.md`](../CLAUDE.md) | Claude Code | **`AGENTS.md` を import したうえで、Claude Code でしか意味を持たない作法**（委譲の呼び方・preview ツール・ハーネスの worktree・権限） | Claude Code 側の作法が変わったとき |
| [`MCP-SERVER.md`](MCP-SERVER.md) | 外部 AI／作業する人 | **IntMap を MCP サーバとして公開する面** — 公開する tool・認証（IntMap 発行のキー）・費用の上限と停止スイッチ・外部入力を命令として扱わない境界 | tool・認証・上限・境界を変えるとき |
| [`AGENT-SETUP.md`](AGENT-SETUP.md) | 同上／Codex | **2 製品の配線図** — 何が共通で、何が製品固有で、**何が手作業で残るか**。Codex の初期設定。**Edge Function の名簿（28 本の名前と `_shared/` の扱い）と `--use-api` の実測、および USB バックアップのスクリプトが守る不変条件（§10）もここが正本**（`AGENTS.md` は 1 行で指すだけ） | 対応する製品・その設定が変わったとき／Edge Function を足す・消すとき／`scripts/backup-usb.ps1` を書き換えるとき |
| [`../CONSTITUTION.md`](../CONSTITUTION.md) | 同上 | **何を守るか** — 製品の不文律、壊れやすい罠、地図・モバイルの作法、鍵とニュースの方針、文書の分担 | ユーザーが方針を変えたとき |
| [`../.agents/rules/execution-strategy.md`](../.agents/rules/execution-strategy.md) | 作業する AI | **どう速く・安全にやるか** — 依頼の分解、並列化と委譲の判断基準、並列編集の隔離、検証の段、context の節約（`AGENTS.md` §5.0 の正本） | 並列化・委譲・検証の方針が変わったとき |
| [`../.agents/rules/no-ad-hoc-hardcoding.md`](../.agents/rules/no-ad-hoc-hardcoding.md) | 作業する AI | **場当たりのハードコーディングの禁止** — 報告された 1 件のための分岐・特例・埋め込み一覧を足さず、その事例を生んだ構造を直す。着手前の 3 問、定数に必ず書く 3 点、実測された失敗の形（`AGENTS.md` §3 の 9 の正本） | 新しい「場当たりの形」を実測したとき（表に 1 行足す） |
| [`../.agents/rules/one-pass-or-a-reason.md`](../.agents/rules/one-pass-or-a-reason.md) | 作業する AI | **一発で決める。繰り返しは失敗が実在したときだけ** — 同じ操作を同じ引数で二度発行しない。繰り返しは観測器の誤報／結果が次の手に届いていない／冪等でない、の症状であって Atlas の判断ではない。⚠ 手数の上限を下げて塞がない（`AGENTS.md` §3 の 11 の正本） | 新しい「繰り返しの形」を実測したとき（表に 1 行足す） |
| [`../.agents/rules/substance-over-form.md`](../.agents/rules/substance-over-form.md) | 作業する AI | **本質的な削除と形式上の削除を区別する** — 能力と品質は下げない。死んだコード・二重実装・重複した入口・二重の正本は承認なしに消す。物差しは「消したあと、何が同じだけ働いているか」（`AGENTS.md` §3 の 1・`CONSTITUTION.md` §0 の 3 の正本） | 削除の判断基準が変わったとき |
| [`../.agents/rules/historical-verification.md`](../.agents/rules/historical-verification.md) | 作業する AI | **歴史地図を機械的検証だけで済ませない** — 門が測るのは形式で、読者に差し出しているのは主張である。年と場所を名指して列挙する、制度の成立・廃止と突き合わせる、上流が述べていない日付を代入しない、被覆は面積で測る、同じ土地の二重主張を係争／重複／継ぎ目に分ける（`AGENTS.md` §3 の 10 の正本） | 歴史地図で「門は緑なのに主張が誤っていた」形を新しく実測したとき |
| [`../.agents/rules/history-coverage.md`](../.agents/rules/history-coverage.md) | 作業する AI | **歴史地図の反対側——被覆は目標・今と同じものを消さない・描かない側へ逃げない** — 描かない理由として認めないもの（部品に合わない・典拠が不完全・ライセンス不明・上流に日付が無い・後の PR・精度不足）、空白より概略、精度の基準は対称に。門 `check:histnotdrawn` | 描かない方へ逃げる形・消しすぎる形を新しく実測したとき |
| [`../.agents/skills/intmap-round/SKILL.md`](../.agents/skills/intmap-round/SKILL.md) | 同上 | **作業 1 本を通す具体的な手順**（Claude `/intmap-round`／Codex `$intmap-round`）— 着手前・作業場（slug）・実装・文書・記録・検証・PR・merge・deployment・終了処理の実行順と、**名前の規約（番号を名前にしない）の正本**。規則ではなく**順番とコマンド** | 工程の順やコマンドが変わったとき |
| `../.agents/roles/*.md` | 同上 | **専用 subagent の定義**（scout / verifier / i18n / implementer / prod-verifier）。本文は起動されたときだけ読まれるので、詳しい手順はここに置く。⚠ **`.claude/agents/` と `.codex/agents/` はここからの生成物**（`npm run check:agents`） | 役割を足す・変えるとき |
| `../CLAUDE.local.md` | このマシンだけ | 資格情報とローカル固有の情報（**追跡対象外**。リポジトリは public） | 資格情報が変わったとき |

## 製品と判断

| 文書 | 対象読者 | 役割 | いつ更新するか |
|---|---|---|---|
| [`../PRODUCT.md`](../PRODUCT.md) | 全員 | **何のためにあり、何ができ、何をやらないか** — 目的・対象・優先順位・非目標・**主要機能一覧**・Atlas の到達点 | 製品方針が変わったとき／機能を追加・撤去したとき |
| [`../DECISIONS.md`](../DECISIONS.md) | 実装する人 | **今も有効な技術判断とその理由**だけ（覆ったら行ごと差し替える） | 判断を新しくしたとき・覆したとき |
| [`../README.md`](../README.md) | 初めて見る人 | リポジトリの入口。何であるか・どう動かすか・言語・出典 | 対外的な説明が変わったとき |
| [`sales/README.md`](sales/README.md) | 営業・問い合わせに答える人／AI | **営業の手引き** — 守ること、顧客区分と入口のページ、相談を受けてからの手順、支援者の掲載の手順、公開ページの数字の正本 | 顧客区分・入口・手順が変わったとき |
| [`sales/pricing.md`](sales/pricing.md) | 同上 | **料金についての現時点の答え**（無料＋寄付・有料プランは未定）と派生の問いへの答え。⚠ 料金の方針の正本は `PRODUCT.md` §2.4 | 料金の方針が承認・変更されたとき |
| [`sales/proposals.md`](sales/proposals.md) | 同上 | **顧客区分ごとの提案書の骨子**（報道・学校/教育委員会・研究/NGO・商用ライセンス・開発者）と、言ってよいこと／いけないこと | 区分か、提供できるものが変わったとき |
| [`sales/faq.md`](sales/faq.md) | 同上 | **問い合わせへの答えとその根拠**（公開ページに載る問いは根拠だけ・文は `scripts/org-pages-text.mjs`） | 新しい問いに答えたとき（1 行足す） |
| [`sales/case-study-template.md`](sales/case-study-template.md) | 同上 | **導入事例の型**と、公開してよい条件（実在・書面の同意・相手が測った数だけ） | 事例の条件か型が変わったとき |
| [`sales/outreach-drafts.md`](sales/outreach-drafts.md) | 同上 | **外へ出す文の下書き（承認待ち・未送信）** — 報道・研究者・開発者への紹介文（en + jp）、経路の候補、送る前の確認 | 文を足した・送った（状態を書き換える）とき |

## 現状仕様

| 文書 | 対象読者 | 役割 | いつ更新するか |
|---|---|---|---|
| [`../Architecture.md`](../Architecture.md) | 実装する人 | **今どうなっているか**の**案内図** — 現状仕様（構造・データフロー・公開契約・不変条件、§1–§18）の「§ → ファイル」の表と各章の要約。**本文は下の `architecture/` の章にある**（他の文書の `Architecture.md §N.x` はこの表で引く） | 章を足す・分けるとき／章の主題が変わったとき |
| [`architecture/01-overview.md`](architecture/01-overview.md) | 同上 | 現状仕様 **§1 概要 (Overview)** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/02-features.md`](architecture/02-features.md) | 同上 | 現状仕様 **§2 主要機能一覧 (Features)** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/03-files.md`](architecture/03-files.md) | 同上 | 現状仕様 **§3 ファイル構成 (Files)** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/04-news.md`](architecture/04-news.md) | 同上 | 現状仕様 **§4 ニュース処理の流れ (News pipeline)** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/05-ai.md`](architecture/05-ai.md) | 同上 | 現状仕様 **§5 AI APIの使い方と鍵管理 (AI usage & key policy)** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/06-supabase.md`](architecture/06-supabase.md) | 同上 | 現状仕様 **§6 Supabase（テーブル・Edge Functions・環境変数）** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/07-map.md`](architecture/07-map.md) | 同上 | 現状仕様 **§7 地図・レイヤー・Globe・ウィジェットの構造** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/08-ui.md`](architecture/08-ui.md) | 同上 | 現状仕様 **§8 UI/UX の構造** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/09-mobile.md`](architecture/09-mobile.md) | 同上 | 現状仕様 **§9 モバイル対応の構造** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/10-i18n.md`](architecture/10-i18n.md) | 同上 | 現状仕様 **§10 多言語対応の構造** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/11-feedback-admin.md`](architecture/11-feedback-admin.md) | 同上 | 現状仕様 **§11 フィードバック・寄付・管理機能** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/12-fragile.md`](architecture/12-fragile.md) | 同上 | 現状仕様 **§12 壊れやすい部分・注意すべき部分** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/13-touch-guide.md`](architecture/13-touch-guide.md) | 同上 | 現状仕様 **§13 触ってよい部分 / 慎重に触るべき部分** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/14-restore.md`](architecture/14-restore.md) | 同上 | 現状仕様 **§14 新しい環境で IntMap を復元する手順** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/15-ops-quality.md`](architecture/15-ops-quality.md) | 同上 | 現状仕様 **§15 運用品質基盤 (CI・テスト・リリース・監視)** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/16-data-protection.md`](architecture/16-data-protection.md) | 同上 | 現状仕様 **§16 データ保護基盤 (migrations・RLS/権限テスト・バックアップ・復元)** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/17-security.md`](architecture/17-security.md) | 同上 | 現状仕様 **§17 セキュリティ基盤** の本文（節番号は案内図と同じ） | その主題の実装を変えたとき（**同じコミットで**） |
| [`architecture/18-area-monitors.md`](architecture/18-area-monitors.md) | 同上 | 現状仕様 **§18 見守る場所 (Watched places)** の本文（節番号は案内図と同じ。§18.2 は撤去済みの旧・地域監視基盤の記録） | その主題の実装を変えたとき（**同じコミットで**） |
| [`FILES.md`](FILES.md) | 同上 | **ファイル台帳**（Architecture §3。節番号は同じ） | `js/` 等にファイルを足す・消す・改名したとき |
| [`MAP-LAYERS.md`](MAP-LAYERS.md) | レイヤーを触る人 | **レイヤー実装の詳細**（Architecture §7.1・§7.2・§7.5–§7.10。節番号は同じ）——気象警報フィード・ラベル・地形と水・物理・ECMWF | 該当のレイヤーの挙動を変えたとき |
| [`HIST-RECONSTRUCTION.md`](HIST-RECONSTRUCTION.md) | 歴史地図を触る人／AI | **IntMap 自身が史実から復元する地方区分**——方法（部品の和集合・所属 1 件ずつの出典）、調書の形式、判定基準、優先順、**どの地域・時代を自作し、どこを取り込み作業として対象外にしたか（典拠とライセンス）** | 調書の形式・部品の集合・判定基準・対象の選び方が変わったとき |
| [キンバリー道路区の史料と照合記録](../scripts/histrecon/districts/wa-kimberley-reconstruction.md) | 歴史地図の検証者 | 官報による法定境界、官製図との照合、海岸線の精度と固定入力 | 史料・入力・形状が変わったとき |
| [ヌラジン・バンブー道路区の史料と照合記録](../scripts/histrecon/districts/wa-nullagine-reconstruction.md) | 歴史地図の検証者 | 官報の有効期間、共有する法定界と1898年官製図から読める区間の精度 | 史料・入力・形状が変わったとき |
| [`GIS-CORE.md`](GIS-CORE.md) | データを持ち込んで分析する人／その層を触る人 | **データセットと処理の基盤の正本** — データセットの契約（`id`・`fields[]` の型づけ規則・`crs`／`sourceCrs`・`provenance`）、処理の宣言と**出力が次の入力になる**規約、各処理が**何を拒み、なぜ拒むか**（コードの全一覧）、プロジェクト保存が**何を保存して何を保存しないか**、横断クエリ（`js/atlas-query.js`）がこの層を引く向き。⚠ 幾何計算の適用範囲と誤差（球面／平面のどちらで測るか）もここが正本 | データセットの契約・処理・拒否コード・保存の形を変えたとき |
| [`DATA-GOVERNANCE.md`](DATA-GOVERNANCE.md) | データを足す人／`data/` へ書く script を触る人 | **同梱データの出自・権利・鮮度の横断的な正本**（#729）— 出自／ライセンス／鮮度／完全性／優先度／重複の**語彙**（機械の正本は `js/data-governance.js`）、governance の記録が**どこに住むか**（束自身・builder の `GOVERNANCE`・レイヤー登録の `rights` と、その 3 つである理由）、`npm run check:datagov` が**何を拒み何を拒まないか**（⚠ 沈黙を拒み、古さは拒まない）、台帳 `data/governance-ledger.json` が**免責ではない**こと、「読者がどこで辿れるか」と「Atlas が何を答えられるか」。⚠ **値を持たない**——ライセンスの表も束の一覧も無く、主題別の正本はこの表が引く。**ブラウザが通信するホストとプライバシー §4 の照合**（規則 `outbound-disclosed`・台帳 `scripts/outbound-hosts.json`）も同じ門 | データ源を足す・変える／`data/` へ書く script を足す／出自・権利・鮮度の語彙を変えたとき／**ブラウザが新しいホストへ通信するようになったとき** |
| [`NEWS-EVENTS.md`](NEWS-EVENTS.md) | ニュースを触る人 | **出来事 (Event) 単位のニュース基盤** — Source Registry・データモデル・クラスタリング・カテゴリ・翻訳・保持期間・運用者の修正経路（Architecture §4 の Event 側の本体） | 収集元・クラスタリング・カテゴリ・保持・翻訳を変えたとき |
| [`ELECTIONS.md`](ELECTIONS.md) | 選挙を触る人 | **国政選挙レイヤーの正本** — データの契約（選挙区と結果の結合・議席の算術）、パックの作り方、境界の「版」が選挙と別である理由、出典とライセンス（表記が再配布の条件になっているもの）、採らなかったデータ源と理由。⚠ 米大統領選レイヤー（`dl-uselect`）は別のレイヤー | 選挙・データ源・契約・収録範囲を変えたとき |
| [`COMPANIES.md`](COMPANIES.md) | 企業を触る人 | **企業アトラス** — 企業プロフィールと世界の実在拠点のデータモデル・出典規約・生成パイプライン・カバレッジ判定（`js/companies.js` の curated 表とライブ時価総額は**そちらが正本**で、ここはその上に載る恒久データ） | 収集元・スキーマ・施設種別の語彙・カバレッジ段位を変えたとき |
| [`SITING.md`](SITING.md) | 産業立地・企業拠点の比較を触る人 | **産業立地データの正本** — 電力・産業用地・労働力・研究・規制を行政区域ごとに公開統計の実数で並べる `data/siting-<国>.json` と `siting.compare`、載せていないもの（gaps）、世界への広げ方 |
| [`AVIATION-ARCHITECTURE.md`](AVIATION-ARCHITECTURE.md) | 航空を触る人 | **航空プラットフォームの構造** — 1回だけ上流を読んで全利用者へ配る配信、IMAV/1 ワイヤ形式、Worker と typed-array ストア、GPU 描画、障害時、巻き戻し | 航空の取得・配信・描画の仕組みを変えたとき |
| [`SHIPS-ARCHITECTURE.md`](SHIPS-ARCHITECTURE.md) | 船舶を触る人 | **船舶プラットフォームの構造** — サーバー側の鍵1本と共有スナップショット、鍵不要の Digitraffic と全球の aisstream、1回の呼び出しの中で開閉する WebSocket、BYOK を残した理由 | 船舶の取得・配信・描画の仕組みを変えたとき |
| [`AVIATION-DATA-SOURCES.md`](AVIATION-DATA-SOURCES.md) | 同上 | **航空データ源の正本** — どの provider が何を返すか、ライセンスと利用条件、実測した上限、採用しなかった候補と理由、出典表記の義務 | provider を足す・変える・条件が変わったとき |
| [`VOLCANO-INTELLIGENCE.md`](VOLCANO-INTELLIGENCE.md) | 火山を触る人 | **火山の深さの正本** — GVP の同梱データと結合鍵、現在の警戒レベルの4段（USGS／気象庁／週間報告／沈黙）、火山灰 SIGMET、公表されたハザード域だけを描く規則、SO₂、周辺人口・空港・地震 | データ源を足す・変える、段を足す、気象庁↔GVP の結合表を変えたとき |
| [`RADIATION.md`](RADIATION.md) | 放射線を触る人 | **実測放射線の正本** — 観測網の採否とライセンス、単位と量の正規化、色の尺度の由来と失効条件、時計との連動、値を読むときの注意、**なぜ EURDEP を使わないか**（技術・ライセンス・取れてしまう迂回路）。⚠ 拡散 simulation（`js/sims.js`）とは別物であることの正本でもある | 観測網を足す・外す、上流の条件が変わる、色の段を動かすとき |
| [`PHOTO-GEOLOCATION.md`](PHOTO-GEOLOCATION.md) | 写真の撮影地点探索を触る人 | **山並み照合の正本** — 二つの矩形（探索範囲と地形取得範囲）、terrarium の欠陥と尖りの除去、順位付け規則がなぜ explainedDeg なのか、実写真 12 枚の評価と適用範囲。⚠ **撮影地点を特定できる完成品ではない**（12 枚中 3 枚しか答えを出さない）ことを最初に書いてある | 照合ロジック・閾値・評価集合を変えたとき |
| [`INTERNET-HEALTH.md`](INTERNET-HEALTH.md) | インターネットの健康状態を触る人 | **どの観測網を、どういう条件で使っているか** — 供給者の一覧と鍵・CORS・ライセンスの実測、**採用しなかった候補とその理由**、範囲→地物の解決と何を拒むか、「打ち間違いと平穏な地球が同じ応答になる」罠 | 供給者を足す・変える、条件が変わったとき |
| [`RADIATION-MODEL.md`](RADIATION-MODEL.md) | 放射性物質拡散を触る人 | **モデルの数の正本** — 事故 × 核種ごとの放出量、地表沈着→線量係数（**どの慣習で採ったか**）、沈着密度による法定区分が**核種ごとに存在したりしなかったりする**こと、環境半減期、乱流と境界層、モンテカルロ誤差、気象場の解像度と領域の上限、そして**このモデルがやらないこと** | 定数を足した・変えたとき／一次資料が改訂されたとき |
| [`AREA-MONITORS.md`](AREA-MONITORS.md) | 同上 | 見守る場所の設計ノート（「変化はコードが決める」規則・旧・地域監視を置き換えた理由・承認待ちの Web Push 設計）。旧・地域監視基盤は撤去済み | 見守る場所の設計を変えたとき／Web Push を承認・実装したとき |
| [`../fonts/README.md`](../fonts/README.md) | 書体を触る人 | **IntMap が全ての文字を描く書体の正本** — 「IntMap内のすべての文字は以下にしろ（恒久的に）」という指示、書記体系ごとの対応表（Inter／Noto Sans JP・SC・TC／Pretendard／Twemoji flags）、同梱ファイルの正体と地図用 SDF グリフアトラスの再生成手順。⚠ **OFL が要求する著作権表示・ライセンス表示そのもの**（同ファイル末尾がそう明言）なので、消したり要約したりしない | 同梱する書体・グリフアトラス・ライセンスが変わったとき |

## 運用

| 文書 | 対象読者 | 役割 | いつ更新するか |
|---|---|---|---|
| [`TESTING.md`](TESTING.md) | 全員 | **何をどう試験するか** — 層・tier・テスト予算・`check:*` ゲート・**セキュリティ検査**・**文書の検査** | 試験を足した・消した・組み替えたとき |
| [`TRANSIT-TIMETABLES.md`](TRANSIT-TIMETABLES.md) | 経路・到達圏を触る人 | **公共交通の時刻表プランナー** — 自前の GTFS 取り込み・商用可ライセンスだけを使う理由（Transitous は既定オフ）・運行日と経由地・公表形状と推定の範囲・候補フィードの診断・国境の扱い・feed 追加の手順 |
| [`RELEASE.md`](RELEASE.md) | リリースする人 | **公開手順の正本** — CI ゲート付き Pages deploy、着地確認、ロールバック | 公開の仕組みが変わったとき |
| [`MONITORING.md`](MONITORING.md) | 運用する人 | 稼働監視とアラート | 監視の構成が変わったとき |
| [`INCIDENT-RESPONSE.md`](INCIDENT-RESPONSE.md) | 障害対応する人 | サイト障害・セキュリティ事案・**DB 事案**の番号つき手順 | 手順が変わったとき |

## データベース

| 文書 | 対象読者 | 役割 | いつ更新するか |
|---|---|---|---|
| [`DATABASE.md`](DATABASE.md) | DB を触る人 | **表・関係・関数・RLS の3大保証**と、それを**証明する pgTAP ハーネス** | 表・ポリシー・RPC を変えたとき |
| [`MIGRATIONS.md`](MIGRATIONS.md) | 同上 | migration の作り方と**本番への当て方**（`db push` は使えない理由を含む） | 適用手順が変わったとき |
| [`BACKUP-RESTORE.md`](BACKUP-RESTORE.md) | 同上 | バックアップ2層・USB extras（Layer 3）と隔離復元のドリル | バックアップ構成が変わったとき |

## セキュリティ

| 文書 | 対象読者 | 役割 | いつ更新するか |
|---|---|---|---|
| [`SECURITY-ARCHITECTURE.md`](SECURITY-ARCHITECTURE.md) | 全員 | **脅威モデル・データフロー・認証認可・公開値と秘密値・残存リスク・本番の手動設定** | 信頼境界・認可・残存リスクが変わったとき |
| [`../SECURITY.md`](../SECURITY.md) | 外部の報告者 | 脆弱性の報告方法 | 連絡先・方針が変わったとき |

## リポジトリの機構

| 文書 | 対象読者 | 役割 | いつ更新するか |
|---|---|---|---|
| [`../.github/pull_request_template.md`](../.github/pull_request_template.md) | PR を出す人／AI | **GitHub が PR 本文に差し込むテンプレート** — 何を書くか（何を・なぜ）と、merge 前に確かめる項目のチェックリスト | 完了工程・ゲート・確認項目が変わったとき |

## マーケティング

| 文書 | 対象読者 | 役割 | いつ更新するか |
|---|---|---|---|
| [`marketing/README.md`](marketing/README.md) | 外へ発信する人／AI | **読者を連れてくる仕組みの索引と、ローンチの段取り** — 何がどこにあるか、**所有者の承認が要ること**、測り方、書き方の約束 | 段取り・承認事項・仕組みが変わったとき |
| [`marketing/press-kit.md`](marketing/press-kit.md) | 記事を書く人 | **生成物**（`node scripts/brand.mjs --write`）——説明文（短・中・長、en/ja）・ポジショニング・数とその持ち主・画像・ロゴ。正本は `scripts/brand-text.mjs` | 手で直さない（正本を直して書き出す） |
| [`marketing/launch-posts.md`](marketing/launch-posts.md) | 投稿する人 | **生成物**——チャネル別の投稿の下書き。正本は `scripts/launch-text.mjs`。貼れる完成形は `node scripts/brand.mjs --print <id>` | 手で直さない（正本を直して書き出す） |

## 履歴（現状ではない）

| 文書 | 役割 |
|---|---|
| [`../dev-notes/`](../dev-notes/) | **開発記録の本体**——**1 エントリ＝1 ファイル**。新しい記録は `<YYYY-MM-DD>-<slug>.md`（front matter に `title`・`date`、分かれば `pr`）。`R<N>.md` は番号で呼んでいた頃の記録、`legacy-index.md` は旧索引の各行（重複を畳んだもの）。書式と手順は `.agents/skills/intmap-round/` §3、生成と検査は `scripts/dev-notes.mjs` |
| [`../DEV-NOTES.md`](../DEV-NOTES.md) | `dev-notes/` への**固定の案内**。**一覧は持たない**（追跡すると並行する PR が全部ここで衝突する）——新しい順の一覧は `node scripts/dev-notes.mjs --list`、形は `npm run check:docs` が照合する |
| [`../DEV-NOTES-ARCHIVE.md`](../DEV-NOTES-ARCHIVE.md) | それ以前の全記録（古い順・通し）。**読むだけ・追記しない** |

> ⚠ **履歴に書いてあるのは「当時そうだった」であって「今もそうである」ではない。**
> `npm run check:docs` は現行文書だけを走査する——歴史は、かつて正しく今は間違っている文を
> 正しく引用するので、そこを検査すると記録された失敗が全部エラーになる。
