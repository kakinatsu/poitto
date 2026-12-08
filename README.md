# ぽいっとすいーぷ（poitto）

毎月の家計精算を「手順」として固定し、余ったお金を全額、借り入れ返済や貯金へ機械的に振り分けるための個人向け家計管理アプリです。
平時は「今あとどれだけ使えるか・デビット理論残高・Suica 等外部払いの枠消化」を即座に確認でき、月 1 回の精算ウィザードで銀行振替チェックリストを自動確定します。
個人情報や実数値はリポジトリに含めず、すべてデプロイ後にアプリ画面から登録する前提で設計されています。

## ドキュメントの読む順番

1. [要件定義書](docs/requirements.md) — 目的、用語・設計原則、機能要件、計算ロジックと具体数値トレース
2. [アーキテクチャ・開発ガイドライン](docs/architecture.md) — 技術スタック、境界設計、型安全規約、認証・機密対策、テスト・CI 方針
3. [コード構成・コーディング規約](docs/coding-guide.md) — フォルダ構成、ライブラリ選定、書き方の約束と、それを機械で強制するしくみ
4. [ドメイン設計](docs/domain-design.md) — 型・状態遷移・計算関数・ユースケース・API・失敗の対応
5. [開発方針（AGENTS.md）](AGENTS.md) — 開発・レビュー・変更範囲のルール
6. [レビュー手順（.agents/verifier.md）](.agents/verifier.md) — 別セッションによる PR レビュー基準
7. [自動デプロイ手順書](docs/deployment.md) — main へのマージで本番に出すしくみと、最初に一度だけ行う準備

## 技術スタック

- **実行基盤 / DB**：Cloudflare Workers (Static Assets) + Cloudflare D1 (SQLite)
- **認証**：Cloudflare Access（Worker でも Access の JWT を検証する）
- **バックエンド / バリデーション**：Hono (`Hono RPC`) + Drizzle ORM + Zod
- **フロントエンド**：React + Vite + Tailwind CSS（PWA / Web Push は今後対応）
- **静的解析 / テスト**：TypeScript (`strict`) + Biome + Vitest + Stryker

## 現在の開発状況

[コード構成・コーディング規約](docs/coding-guide.md) §7 の 5 段階のうち、段階 1・2 が完了し、段階 3 のコードが main に入っています。いまは段階 3 の本番公開の途中です。

| 段階 | 状況 |
| :--- | :--- |
| 1. ドメイン計算と単体テスト | 完了。明細出力（`statement`）とショートカット入力の補完（`resolveShortcutExpense`）は、使う段階で作る |
| 2. API の契約 | 完了 |
| 3. 細い縦串を 1 本、本番まで | コードは完了（初回セットアップ・カテゴリの登録・支出の記録・ダッシュボードの API と最小限の画面、Access の JWT 検証）。本番の準備と、本番での動作確認が残っている |
| 4. API の結合テストのシナリオ | 未着手 |
| 5. 画面（精算ウィザード・マスタ管理ほか） | 未着手 |

いまの画面でできるのは、初回セットアップ、カテゴリの登録、支出の記録と「実質あと使える額」の表示までです。月 1 回の精算、定期支出のマスタ、iPhone ショートカットからの入力、通知はまだ使えません。

検査は次のコマンドで手元でも実行できます（Node.js 24）。

```sh
npm ci
npm run lint       # biome ci --error-on-warnings .
npm run typecheck  # tsc --noEmit（サーバー・結合テスト・画面の 3 つ）
npm test           # vitest run --coverage
npm run mutation   # stryker run
npm run build      # vite build（画面を dist に出力）
```
