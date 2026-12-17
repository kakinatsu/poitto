# ぽいっとすいーぷ（poitto） アーキテクチャ・開発ガイドライン

作成：2026-12-04
改訂：2026-12-06（カスタムドメインでの公開、および Worker 側での Cloudflare Access JWT 検証を追加）
改訂：2026-12-07（ミューテーションテストの対象に `src/contract/` を追加）
改訂：2026-12-07（Workers Secrets の本番登録手段に Cloudflare ダッシュボードを追加）
改訂：2026-12-11（CI の項目に画面のビルドを追加（§5.2））
改訂：2026-12-18（CI の項目に、コードから生成した DB の表定義と API の定義の照合を追加（§5.2））

本ドキュメントは、家計管理アプリ「ぽいっとすいーぷ」（リポジトリ名：`poitto`）の技術構成、設計原則、コーディング規約（型安全・静的解析）、および公開リポジトリとしてのセキュリティ・運用ルールを定義する。

## 1. 技術スタック

Cloudflare の無料枠内で完結し、個人で長期保守しやすい王道かつ型安全な TypeScript フルスタック構成を採用する。

| レイヤー | 採用技術 | 選定理由・役割 |
| :--- | :--- | :--- |
| **実行基盤** | **Cloudflare Workers** (Static Assets) | フロントエンド配信と API を単一プロジェクトで完結。個人利用のため無料枠内で運用 |
| **データベース** | **Cloudflare D1** (SQLite) | サーバーレス SQLite。ローカル開発（Wrangler）やマイグレーションが容易 |
| **バックエンド API** | **Hono** (TypeScript) | Workers の事実上の標準。`Hono RPC` によりフロントエンドと API の型を完全共有 |
| **ORM** | **Drizzle ORM** | 型安全なクエリビルダー。D1 用マイグレーション生成に対応 |
| **バリデーション** | **Zod** | API 入口での外部入力検証およびドメイン型への変換 |
| **フロントエンド** | **React + Vite + Tailwind CSS** | 情報量が多く保守しやすい王道構成 |
| **Linter / Formatter** | **Biome** | Rust 製の高速な静的解析・フォーマットツール |
| **テスト** | **Vitest** | ドメインロジックおよび計算式の単体テスト |

## 2. アーキテクチャと境界設計（入口・内部・出口）

計算ロジックをフレームワークや DB から完全に隔離し、「入口と出口を型で固める」構造とする。

```text
.
├── docs/
│   ├── requirements.md   # 要件定義書
│   ├── architecture.md   # 本ドキュメント（設計・開発ルール）
│   ├── schema.md         # DBスキーマ・ドメインモデル定義
│   ├── coding-guide.md   # フォルダ構成・ライブラリ選定・コーディング規約
│   ├── domain-design.md  # ドメインの型・計算関数・ユースケース・API の設計
│   ├── ui-design.md      # UI の情報設計・デザインシステム・画面仕様
│   └── deployment.md     # 自動デプロイの構成
└── src/
    ├── domain/           # 【内部】純粋な TypeScript の計算ロジック・ドメイン型（DB/HTTP非依存）
    ├── usecase/          # DB の読み込み → ドメインの計算 → 書き込みの手順
    ├── contract/         # API の入出力の形（Zod スキーマ）。api と web が共有する
    ├── db/               # Drizzle スキーマ定義・リポジトリ層（D1 アクセス）
    ├── runtime/          # 時計など Workers 固有の処理
    ├── api/              # 【入口・出口】Hono ルーティング・Zod バリデーション
    └── web/              # React 画面コンポーネント（Hono RPC 経由で API と通信）
```

フォルダの詳細、層どうしの依存の向き、およびそれを強制する lint の設定は、[コード構成・コーディング規約](coding-guide.md) を正本とする。

### 境界のルール
1. **入口（`src/api/`）**：外部からの入力（Web UI、iPhone ショートカット）はすべて `unknown` として扱い、Zod スキーマによる検証を通過させて初めてドメイン型へ変換する。
2. **内部（`src/domain/`）**：総スイープ額・記録漏れ・予算の枠の算出、端数処理などの核となるロジックはすべて純粋関数として実装する。外部 I/O（DB・時刻・ネットワーク）を直接呼ばない。
3. **出口（`src/api/` → `src/web/`）**：`Hono RPC` を用いてバックエンドのレスポンス型をフロントエンドへ直接伝播させる。API 仕様変更時の不整合をコンパイルエラーで検知する。

## 3. 型安全・コーディング規約（厳格モード）

Rust 等における「コンパイラと型でバグを未然に防ぐ」設計思想を TypeScript で徹底する。

### 3.1 禁止事項（静的解析・コンパイラで強制）
- **`any` 型の禁止**：`Biome` の `noExplicitAny` をエラーに設定する。未知の型は `unknown` を使う。
- **非 null アサーション（`!`）の禁止**：`Biome` の `noNonNullAssertion` をエラーに設定する。
- **型アサーション（`as`）の原則禁止**：型の強制上書きを避け、型ガードや Zod のパースを使用する。
- **ドメイン層での `throw`（例外）禁止**：失敗しうる処理は戻り値の型で表現する。

### 3.2 必須とする型設計パターン
- **厳格な `tsconfig.json`**：
  - `strict: true`
  - `noUncheckedIndexedAccess: true`（配列やオブジェクトのインデックス参照を `T | undefined` にし、境界外アクセスを型で防ぐ）
  - `exactOptionalPropertyTypes: true`
- **Branded Types（Newtype パターン）**：
  - 金額（円）・比率（%）などのプリミティブ値を単なる `number` で混ぜない。
  - 例：`type Yen = number & { readonly __brand: "Yen" }`（整数チェックを通った値のみ生成可能にする）
- **`Result` 型によるエラーハンドリング**：
  - `better-result` を用い、呼び出し側にエラー処理を強制する（選定理由は [コード構成・コーディング規約](coding-guide.md) §3.3）。
- **`switch` の網羅性チェック**：
  - `switch` 文に `default` 節を書かずにすべての `case` を書き、Biome の `useExhaustiveSwitchCases` で網羅性を検査する。状態追加時の処理漏れを lint エラーにする（詳細は [コード構成・コーディング規約](coding-guide.md) §4.4）。

## 4. 認証・セキュリティ・公開リポジトリ運用

本リポジトリは Public（公開）を前提とするため、個人情報と認証情報の流出を仕組みで防ぐ。

### 4.1 認証方式
- **Web 画面（個人利用）**：**Cloudflare Access (Zero Trust)** を前段に配置する。アプリ本体にログイン機能やパスワード管理を実装せず、許可された本人のアカウントのみを通過させる。
  - **公開 URL**：アプリはカスタムドメインで公開し、`workers.dev` およびプレビュー URL は無効化して、Access を経由しないアクセス経路を残さない。
  - **Worker 側での JWT 検証**：Worker 側でも、Cloudflare Access がリクエストに付与する JWT（`Cf-Access-Jwt-Assertion` ヘッダー）を検証し、検証に失敗したリクエストは拒否する。万が一 Access の設定漏れやバイパス経路が生じても、未認証アクセスがデータへ到達しないようにするためである（[Validate JWTs](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)）。検証に必要な設定値（チームドメイン・Access アプリケーションの AUD タグ）の受け渡し方法や、実装手段（Web Crypto API による自前実装かライブラリ利用か）は段階 3 で決定する。
- **iPhone ショートカット連携 API**：対象エンドポイント（例：`POST /api/shortcut/expenses`）のみ Cloudflare Access をバイパスし、JWT 検証の代わりに `Authorization: Bearer <TOKEN>` ヘッダーで Workers Secrets の API トークンを検証する。
- **リマインダー通知**：Cloudflare Workers の Cron Triggers を使用し、設定した精算目安日・翌日（例：毎月25日・26日や月初）に **Web Push（PWA ＋ Service Worker ＋ Push API）** で通知を配信する。Workers 上で Web Crypto API による VAPID 署名およびペイロード暗号化を行い、Push 購読情報は D1 に保存する。
  - **既知の制約・確認事項**：iOS（16.4 以降）で Web Push を受信するには Safari の「ホーム画面に追加」（PWA 化）が必須となる。また、Cloudflare Access 前段でのセッション切れ時にも通知配信・受信が破綻しないよう通知ペイロードは自己完結させ、実機デプロイ後に配信・タップ時の復帰挙動を検証する。

### 4.2 公開リポジトリの個人情報・機密対策
1. **個人の数値・口座情報をコードに書かない**：給料、固定費内訳、借入の返済額などの実数値はコード・SQL・テストに一切記載せず、デプロイ後にアプリ画面（予算マスタ）から D1 へ登録する。テストやドキュメントの例にはすべてダミー値を使用する。
2. **機密情報は Secrets 管理**：Cloudflare Access の JWT 検証用設定値（`ACCESS_TEAM_DOMAIN`・`ACCESS_AUD`）や、API トークン・VAPID 秘密鍵・公開鍵（Web Push 用）は、Cloudflare ダッシュボード（Worker の `Variables and Secrets` で Type に `Secret` を指定）または `wrangler secret put` で本番環境へ注入し、GitHub Actions には渡さない（手順は [自動デプロイ手順書](deployment.md) 手順 7）。ローカル開発時は `.dev.vars` を使用し、`.gitignore` に登録する。
3. **`wrangler.toml` の扱い**：環境固有 ID（`database_id` 等）を含む `wrangler.toml` は `.gitignore` 対象とし、リポジトリにはテンプレートとして `wrangler.toml.example` のみをコミットする。

## 5. テスト・静的解析・CI 戦略

コーディングミスを人間ではなく機械が弾くパイプラインを、初期構築の段階から導入する。

### 5.1 テスト方針（Vitest）
- **`src/domain/` の単体テストを必須化**：以下の主要シナリオおよびエッジケースをテストケースとして固定する（具体的な数値例は [要件定義書 §6](requirements.md#6-計算ロジックすべて整数の円で計算) の計算トレースを参照）。
  1. 初回精算（セットアップで写した正味残高からの見込み、使い始める前のカード未払いをメイン口座に残すための総スイープ額の減額）
  2. 通常月（記録漏れの自動計上、二重入力・返金時の負の記録漏れの許容、期間中に引き落とされた定期支出の判定）
  3. 予算の枠（平日型の平日数と祝日、期間型の今週の枠の割り振りと、目安日を過ぎた週）
  4. 総スイープ額がマイナスの赤字月（貯金口座残高非検証での確定・補填提示・臨時収入調整）
  5. 年払いサブスクの月割り積立（1円未満切り上げ）と積立残高、および総スイープ額の配分端数・固定額キャップ（比率指定の 1 円未満切り捨て＋合計一致、固定額超過時のキャップ）
  6. 来月補充額マイナス時の逆方向振替（余剰回収）
  7. 直近 1 回の精算取り消し可否判定（次サイクル支出 0 件時は許可、1 件以上存在時や過去回は拒否）

### 5.2 CI（GitHub Actions）
プッシュおよびプルリクエスト作成時に以下を自動実行し、すべてパスすることをマージ条件とする。
1. **フォーマット・静的解析**：`biome ci --error-on-warnings .`
2. **型チェック**：`tsc --noEmit`
3. **ビルド**：`vite build`（型チェックでは見つからない、CSS の読み込み失敗などを検出する）
4. **テスト**：`vitest run --coverage`（カバレッジの下限を強制する）
5. **ミューテーションテスト**：`stryker run`（`src/domain/`・`src/contract/` の変異スコア 100%）
6. **DB の表定義の照合**：`tbls lint`・`tbls diff`（`migrations/` から作った DB と、生成した表定義 `docs/generated/db/` が一致するか）
7. **API の定義の照合**：テスト（4）の一部として、アプリから作った OpenAPI の定義と、生成した API の定義 `docs/generated/api/` が一致するかを確かめる

文書（拡張子 `.md` のファイル）だけを変えたプルリクエストでは、6 以外を実行せずに CI を成功させる。文書の変更は、どの項目の結果も変えないからである。ただし、コードから生成した文書は例外とする。`docs/generated/db/` は 6 が照合するので、文書だけの変更でも 6 を動かす。`docs/generated/api/` を変えたプルリクエストは文書だけの変更とみなさず、すべてを実行する。どちらも、生成物を手で書き換えた変更を検査なしで通さないためである。生成のしくみと作り直す手順は、[コードから生成した文書](generated/README.md) にある。

各項目の詳細と下限の値は、[コード構成・コーディング規約](coding-guide.md) §5・§6 を正本とする。
