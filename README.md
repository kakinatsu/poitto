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

## 採用予定の技術スタック

- **実行基盤 / DB**：Cloudflare Workers (Static Assets) + Cloudflare D1 (SQLite)
- **バックエンド / バリデーション**：Hono (`Hono RPC`) + Drizzle ORM + Zod
- **フロントエンド**：React + Vite + Tailwind CSS（PWA / Web Push 対応）
- **静的解析 / テスト**：TypeScript (`strict`) + Biome + Vitest

## 現在の開発状況

[コード構成・コーディング規約](docs/coding-guide.md) §7 の段階 1（初期構築とドメイン計算）を終え、段階 2（API の契約）に進むところです。

検査は次のコマンドで手元でも実行できます（Node.js 24）。

```sh
npm ci
npm run lint       # biome ci --error-on-warnings .
npm run typecheck  # tsc --noEmit
npm test           # vitest run --coverage
npm run mutation   # stryker run
```
