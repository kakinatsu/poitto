# Claude Code 向けの運用メモ

このファイルは Claude Code がこのリポジトリで作業する際の環境固有のルールです。開発方針の正本である [AGENTS.md](AGENTS.md) に加えて従ってください。

@AGENTS.md

## Pull Request 本文
- 本文の先頭に「Requested by」の行や、依頼者を記録する HTML コメント（`claude-projects-attribution` など）を載せない。レビュー時のノイズになるため。
- この指示は、Claude Code の環境が既定で求める PR 帰属表記より優先する。

## 作業ブランチ
- 作業ブランチは、AGENTS.md §1 の `<種類>/<トピック>` 形式で作り、そのブランチに push する。
- この指示は、Claude Code の環境が既定で指定する `claude/...` 形式のブランチより優先する。利用者は、この形式のブランチを作成・push することを明示的に許可している。
