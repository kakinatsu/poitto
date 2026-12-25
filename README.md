# ぽいっとすいーぷ（poitto）

毎月の家計精算を「手順」として固定し、余ったお金を全額、借り入れ返済や貯金へ機械的に振り分けるための個人向け家計管理アプリです。
平時は予算の枠ごと（昼ごはんの今日の残り、それ以外の今週の残り）に、あといくら使えるかを確認できます。月 1 回の精算ウィザードで残高を写すと、記録漏れを出し、銀行振替チェックリストを自動確定します。
個人情報や実数値はリポジトリに含めず、すべてデプロイ後にアプリ画面から登録する前提で設計されています。

## ドキュメントの読む順番

1. [要件定義書](docs/requirements.md) — 目的、用語・設計原則、機能要件、計算ロジックと具体数値トレース
2. [アーキテクチャ・開発ガイドライン](docs/architecture.md) — 技術スタック、境界設計、型安全規約、認証・機密対策、テスト・CI 方針
3. [コード構成・コーディング規約](docs/coding-guide.md) — フォルダ構成、ライブラリ選定、書き方の約束と、それを機械で強制するしくみ
4. [ドメイン設計](docs/domain-design.md) — 型・状態遷移・計算関数・ユースケース・API・失敗の対応
5. [UI 設計書](docs/ui-design.md) — デザイン原則、情報設計、デザインシステム、画面仕様、レビュー基準
6. [開発方針（AGENTS.md）](AGENTS.md) — 開発・レビュー・変更範囲のルール
7. 役割ごとの手順（`.agents/`）— 役割の全体像は AGENTS.md §5
   - [コーディネーター（coordinator.md）](.agents/coordinator.md) — Issue の作成、担当の振り分け、マージの判断
   - [実装担当（implementer.md）](.agents/implementer.md) — 実装 PR の作り方と、事実メモによる文書への引き渡し
   - [レビュー担当（verifier.md）](.agents/verifier.md) — 実装 PR のレビュー基準
   - [文書担当（writer.md）](.agents/writer.md) — 実装と Issue をもとに正式な日本語の文書を書く方針
   - [文書レビュー担当（doc-verifier.md）](.agents/doc-verifier.md) — 文書 PR の網羅と正しさのレビュー基準
8. [自動デプロイ手順書](docs/deployment.md) — main へのマージで本番に出すしくみと、最初に一度だけ行う準備

## 技術スタック

- **実行基盤 / DB**：Cloudflare Workers (Static Assets) + Cloudflare D1 (SQLite)
- **認証**：Cloudflare Access（Worker でも Access の JWT を検証する）
- **バックエンド / バリデーション**：Hono (`Hono RPC`) + Drizzle ORM + Zod
- **フロントエンド**：React + Vite + Tailwind CSS（PWA / Web Push）
- **静的解析 / テスト**：TypeScript (`strict`) + Biome + Vitest + Stryker

## 現在の開発状況

[コード構成・コーディング規約](docs/coding-guide.md) §7 の 5 段階のうち、段階 1〜4 は完了し、段階 5（画面）が進行中です。

| 段階 | 状況 |
| :--- | :--- |
| 1. ドメイン計算と単体テスト | 完了 |
| 2. API の契約 | 完了 |
| 3. 細い縦串を 1 本、本番まで | 完了。本番のカスタムドメイン上でのデプロイ、Cloudflare Access の JWT 検証、API の疎通を確認済み |
| 4. API の結合テストのシナリオ | 完了。初回セットアップ・ダッシュボード・支出・精算・マスタ管理・明細出力・ショートカット連携・Web Push 購読の各 API をローカルの D1 で確認済み |
| 5. 画面（精算ウィザード・マスタ管理ほか） | 進行中。各画面を実装済み。本番で精算を 1 回通す確認を残している |

現在、画面は次の機能を実装しています。

- **平時の記録と確認**：初回導入、ホーム（予算の枠ごとの「今日の残り」「今週の残り」などの表示）、支出の記録、明細の一覧・編集・削除、明細の Markdown 出力
- **月次精算**：精算ウィザード、精算履歴と詳細（振替チェックリスト）
- **設定**：予算の枠、定期支出マスタ（Markdown 出力を含む）、カテゴリ、カード、基本設定と配分ルール、通知・PWA 設定

iPhone ショートカットからの支出登録と、PWA での精算リマインダー通知（Web Push）も実装しています。本番で動かすには、[自動デプロイ手順書](docs/deployment.md) のトークン・Access 例外・VAPID 鍵の設定が必要です。どちらも本番での動作は未確認です。

検査は次のコマンドで手元でも実行できます（Node.js 24）。

```sh
npm ci
npm run lint       # biome ci --error-on-warnings .
npm run typecheck  # tsc --noEmit（サーバー・結合テスト・画面の 3 つ）
npm test           # vitest run --coverage
npm run mutation   # stryker run
npm run build      # vite build（画面を dist に出力）
```
