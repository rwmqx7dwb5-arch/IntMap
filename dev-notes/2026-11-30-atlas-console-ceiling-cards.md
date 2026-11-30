---
title: atlas-console の天井を場所カードの分だけ上げ直す——同時に下げた天井と重なって main が赤になった
date: 2026-11-30
pr: 1559
---

〈何が起きたか〉 場所カード（`dev-notes/2026-11-28-atlas-entity-cards.md`）の PR は、そのブランチの CI で
`atlas-console` チャンク +9.5 kB を測り、天井を上げて緑で merge された。同じ時間帯に、天井を main の実測まで
下げる bot の PR が先に merge されていたため、merge 後の main では 1580.7 kB が新しい天井 1571.4 kB（幅 7.9 kB）を
超え、`check:perf` が赤になって公開が止まった。

〈何をしたか〉 `node scripts/perf-budget.mjs --update` で、超えた 1 行（`atlas-console` 1571.4 → 1580.7 kB）だけを
上げた。増えた中身は場所カード（識別子でのまとめ・出典ラベルでの命名・図形ごとの切り替え）で、理由は元の記録の
§4 に書いたとおり。ほかの行は触っていない。

〈教訓〉 天井を上げる PR と下げる PR が同時に走ると、どちらのブランチの CI も緑のまま、main だけが赤になりうる。
merge 後の main の CI を待つ工程（`AGENTS.md` §5.1）が、それを捕まえた。
