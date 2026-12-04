# Gemini / Antigravity 向けの運用メモ

このファイルは Gemini / Antigravity がこのリポジトリで作業する際の環境固有のルールです。開発方針の正本である [AGENTS.md](AGENTS.md) に加えて従ってください。

## Pull Request の作成方法

- この環境では、GitHub MCP の `create_pull_request` が表示するインタラクティブな PR 作成フォームを利用者が閲覧・操作できません。**PR 作成に GitHub MCP の `create_pull_request` は使わないでください。**
- PR は次の手順で `gh pr create` を使って作成してください。
  1. ブランチ作成とコミットの push は、GitHub MCP の `create_branch` / `push_files`、または `git push` で行う。
  2. PR 本文は PowerShell の引用符・エスケープ崩れを避けるため、一時ファイル（例：`<appDataDir>\brain\<conversation-id>\scratch\pr_body.md`）に書き出す。
  3. 以下の形式で `gh pr create` を実行する（`gh` は `AppData\Roaming\GitHub CLI\config.yml` の参照とネットワーク通信が必要なため、サンドボックスで拒否された場合は `BypassSandbox: true` で再実行する）。
     ```powershell
     gh pr create --repo kakinatsu/poitto --base <baseブランチ> --head <headブランチ> --title "<タイトル>" --body-file <本文ファイルパス>
     ```
  4. 作成後、GitHub MCP の `pull_request_read`（`get_diff` / `get_check_runs`）または `gh pr view` で差分と CI の起動を確認する。
- PR へのレビューコメント投稿など、フォームが出る可能性がある書き込み操作も同様に `gh pr review` / `gh pr comment`（`--body-file` 指定）を優先してください。
