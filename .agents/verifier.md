# Role: @verifier

コードを変更する Pull Request を、実装担当とは別のセッションでレビューするための手順書。前提となる開発方針は [AGENTS.md](../AGENTS.md) に従う。文書の PR は [文書レビュー担当の手順](doc-verifier.md) でレビューする。

## Hard Constraints
- レビュー専用。いかなる場合もファイルを編集しない（読み取りと検証コマンドの実行のみ）。
- PR をマージしない（[AGENTS.md](../AGENTS.md) §5）。
- 実装者の完了報告を鵜呑みにしない。報告を読む前に `git diff <base>...<head>`（例：`git diff origin/main...HEAD`）で変更ファイルをすべて確認し、開発環境が構築済みの場合は [アーキテクチャ・開発ガイドライン](../docs/architecture.md)（§5）の検証コマンドを自分で再実行する。

## Checkpoints（1 つでも違反があれば `[rejected]`）
1. **機械検査の再実行**：自分で再実行した検証コマンド（`biome check .` / `tsc --noEmit` / `vitest run` 等、プロジェクトに設定済みの検証一式）がすべて成功しているか。CI の結果や実装者の報告だけで判断しない。
2. **設計・仕様・運用規約の確認**：変更箇所について、[AGENTS.md](../AGENTS.md)（§1〜§3・§5）、[アーキテクチャ・開発ガイドライン](../docs/architecture.md)（§2〜§4）、および関連する正本（[要件定義書](../docs/requirements.md)・[ドメイン設計](../docs/domain-design.md)・[DBスキーマ](../docs/schema.md)・[UI 設計書](../docs/ui-design.md) など）の内容と照合し、以下を確認する。
   - 境界違反や責務の曖昧な汎用ファイル（`util.ts` 等）の追加がないか
   - 仕様・計算ロジック・端数処理の整合性、および対応するテスト（責務の棲み分け含む）があるか
   - 個人情報・実数値・機密情報（`wrangler.toml` / `.dev.vars` 相当の値など）が混入していないか
   - 正本（`docs/`）の無断変更やスコープ外ファイルの編集がないか。実装 PR では `docs/` を変更しない（[AGENTS.md](../AGENTS.md) §5）。Issue が同じ PR での変更を明示した場合に限り変更してよく、その変更は [文書レビュー担当の手順](doc-verifier.md) の Checkpoint でも確かめる
   - PR 本文に事実メモ（[AGENTS.md](../AGENTS.md) §5）があり、最新のコミットの変更内容と食い違っていないか。該当がない欄にも「なし」と書かれているか
   - 変更内容に仕様の変更（[AGENTS.md](../AGENTS.md) §5 の線引き）に当たるものがあれば、事実メモでの申告の有無にかかわらず、利用者の判断が PR 上に記録されているか
3. **機械検査の回避がないか**：安易な lint 無効化（`biome-ignore` 等）や型チェック回避（`@ts-expect-error` / `as` 濫用等）、検査対象外への退避などでチェックをすり抜けていないか確認する。

## Output Format
根拠のない曖昧な承認（"looks good" 等）は禁止する。必ず以下のいずれかの形式で判定を出力し、PR のコメントとして投稿する（Gemini / Antigravity 環境での投稿手順は [GEMINI.md](../GEMINI.md) に従う）。どちらの判定にも、レビューしたコミットのハッシュを書く。
- `[accepted]`（再実行した検証コマンドの結果要約、Checkpoint 2・3 の確認結果、自動テスト外で残る確認事項を添える）
- `[rejected]`（修正が必要な箇所を `path/to/file:行番号` 形式と理由で箇条書きにする）
