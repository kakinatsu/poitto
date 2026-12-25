# ぽいっとすいーぷ（poitto） コード構成・コーディング規約

作成：2026-12-04（提案）
改訂：2026-12-06（`cycle/` フォルダの追加、外部払い実績の上限例外、段階 1 で未実装とした項目の扱い、段階 3 の Access JWT 検証を反映）
改訂：2026-12-07（画面の中で見た目と処理を分ける方針（§2.5）を追加）
改訂：2026-12-07（ミューテーションテストの対象に `src/contract/` を追加（§5.1・§5.2・§6））
改訂：2026-12-10（段階 4 で追加した明細出力の扱い（§7）と、型検査・lint の速さの計測結果（§8）を反映）
改訂：2026-12-10（PR #64 で決めた画面のライブラリ（wouter・swr・Testing Library・jsdom）、`web` のテストの書き方、`web` の lint と CSS の検査を反映）
改訂：2026-12-11（CI で実行する項目に画面のビルドを追加（§6））
改訂：2026-12-11（`runtime` で使える外部ライブラリに Web Push 用のライブラリを追加（§2.1・§2.3・§3.1））
改訂：2026-12-18（コードから生成する文書の置き場所、tbls、および CI での生成物の照合を追加（§2.1・§3.1・§6））

本書は、アプリのコードを書き始める前に、次の 4 点を決める。

- フォルダ構成と、層どうしの依存の向き
- 主要ライブラリの選定と理由
- コーディング規約と、それを機械で強制するしくみ
- 実装を進める順番

技術スタックと境界設計の大枠の正本は [アーキテクチャ・開発ガイドライン](architecture.md)、業務要件と計算式の正本は [要件定義書](requirements.md)、テーブル定義の正本は [DBスキーマ](schema.md) である。本書はそれらを具体的なコードの形に落とす文書であり、仕様は転記せず節番号で参照する。ドメインの型・計算関数・ユースケース・API の具体的な設計は [ドメイン設計](domain-design.md) に、UI の情報設計・デザインシステム・画面仕様は [UI 設計書](ui-design.md) に書く。

## 0. この文書の読み方

### 0.1 読み手と方針
- 本書の規約に従うのは、コードを書くエージェント（Claude Code・Gemini など）である。利用者は、規約に照らして PR をレビューする。
- 規約は、書きやすさより「誤りを機械で検出できること」を優先する。迷ったら、より厳しい側を選ぶ。
- 機械で検出できる規約は、すべて CI で落とす。人のレビューに頼る規約は、本書 §6.3 に挙げたものに限る。

### 0.2 事実と意見の区別
- 断定で書いた文は、調べた事実か、本書で決める約束である。
- 「〜と思います」「〜の可能性があります」と書いた文は、作成者の意見や推測である。
- 「手元で確認済み」と書いたものは、2026-12-04 に作成者が実際にツールを動かして確かめた結果である。

## 1. この構成で防ぎたい失敗

このアプリで最も避けたいのは、お金の計算が狂うことである。そこで、構成と規約は次の失敗を防ぐことを優先する。

| 防ぎたい失敗 | 防ぎ方 | 判断に使う観測 |
| :--- | :--- | :--- |
| 総スイープ額などの計算式が、要件の計算例と食い違う | 計算をすべて `src/domain/` に集め、要件 §6 の計算例をそのままテストにする | `vitest run` で例1〜例4 のテストが通るか |
| テストはあるが弱く、計算や入力検証の誤りを見逃す | `src/domain/`・`src/contract/` にミューテーションテストをかけ、生き残った変異を 0 にする | Stryker の変異スコアが 100% か |
| 計算が DB や現在時刻に引きずられ、テストで再現できない | ドメイン層から DB・HTTP・現在時刻・乱数に触れないことを、lint で強制する | `biome ci` がエラーを出すか |
| 円と比率、円と日数のような、意味の違う数を混ぜて計算する | 金額・比率・日付・ID を、それぞれ専用の型にする | `tsc --noEmit` が型エラーを出すか |
| 小数の円が紛れ込む（例：`39583 × 0.3` をそのまま保存する） | 円の型は整数しか作れないようにし、比率は整数のベーシスポイントで持つ | 型エラーと、性質ベースのテスト |
| 失敗しうる処理の失敗を、呼び出し側が無視する | ドメインとユースケースの失敗は、例外ではなく `Result` で返す | 成功を確かめずに値を取り出すと型エラーになる |
| 状態の種類を足したとき、対応の書き漏れが残る | `switch` から `default` を締め出し、網羅性を lint で検査する | `useExhaustiveSwitchCases` がエラーを出すか |
| 値を途中で書き換え、別の場所の計算が狂う | ドメインとユースケースで、`let`・破壊的な配列操作・`delete` を禁止する | `biome ci` がエラーを出すか |
| 画面と API で、入出力の形がずれる | 入出力の形を Zod のスキーマ 1 か所に書き、API と画面の両方がそれを使う | 形を変えると、使う側で型エラーになる |
| 画面の見た目を直したつもりで、API の呼び出しや入力の扱いを壊す | 画面を「データと状態」「見た目の部品」「つなぎ」「デザインの値」に分け、見た目の部品から API を呼べなくする（本書 §2.5） | 禁じた import や生の色の値を書くと、`biome ci` がエラーを出すか |

一方、次の失敗はこの構成では防げない。

- 要件そのものの誤り。テストは要件の計算例に合わせるので、計算例が間違っていればテストも間違う。
- 本番でしか起きない不具合。Cloudflare Access、iPhone ショートカット、Web Push の受信は、自動テストでは確かめられない［AGENTS.md §3］。

## 2. フォルダ構成

### 2.1 全体

```text
.
├── docs/                      # 仕様と設計（正本）
│   └── generated/             # コードから生成した文書（DB の表定義・API の定義）。手で書き換えない
├── migrations/                # D1 のマイグレーション（SQL）
├── biome-plugins/             # Biome の独自ルール（GritQL）
├── test/
│   ├── integration/           # db と usecase の結合テスト（ローカルの D1 を使う）
│   └── scenarios/             # API に対する結合テストのシナリオ（本書 §5.3）
└── src/
    ├── worker.ts              # Workers の入口。依存を組み立て、fetch と scheduled（Cron）を束ねる
    ├── domain/                # 【内部】計算とルール。純粋な TS だけで書く
    │   ├── ids.ts             # CycleId などの ID 型
    │   ├── non-empty-text.ts  # 空でない文字列（カテゴリ名・返済先の名称など）
    │   ├── money/             # 円（Yen）・比率（RatioBp）の型と演算
    │   ├── calendar/          # 暦日（PlainDate）・時刻（Instant）・給料日・精算目安日・給料月
    │   ├── cycle/             # 開いた／閉じたサイクルの型（settlement と budget で共用）
    │   ├── budget/            # ダッシュボードの計算（理論残高・実質あと使える額・ペース）［要件 §5.1］
    │   ├── recurring-cost/    # 定期支出の発生パターンと、精算の下書き行の初期状態［要件 §5.3-2］
    │   ├── settlement/        # 精算（総スイープ額・配分・振替リスト・取り消しの可否）［要件 §5.3・§6］
    │   └── statement/         # 明細の Markdown 出力［要件 §5.7］
    ├── usecase/               # 【手順】DB の読み込み → ドメインの計算 → 書き込みの流れ
    │   ├── ports.ts           # ユースケースが必要とする口（リポジトリ・時計）の型
    │   └── <機能>/            # 例：settlement/complete-settlement.ts
    ├── contract/              # 【境界の約束】API の入出力の形（Zod スキーマ）。api と web が共有する
    ├── db/                    # 【出口】Drizzle のテーブル定義と、ports.ts のリポジトリの実装
    │   ├── schema.ts
    │   └── repositories/
    ├── runtime/               # 【出口】Workers 固有の処理（時計の実装、環境変数の読み取り）
    ├── api/                   # 【入口】Hono のルーティング・認証・失敗から HTTP 応答への対応づけ
    │   ├── app.ts
    │   ├── app-type.ts        # 画面に渡す API の型だけを書くファイル（本書 §2.3）
    │   └── routes/
    └── web/                   # 画面（React）。最後に作る。中の分け方は本書 §2.5
```

[アーキテクチャ・開発ガイドライン](architecture.md) §2 の 4 層（`domain`・`db`・`api`・`web`）に対し、次を足す。

- **`src/usecase/`**：「精算を完了する」のような、DB の読み込み → 計算 → 書き込みの流れを置く。API のハンドラーに流れを書くと、入力の解釈・業務の手順・HTTP の応答が 1 つの関数に混ざる。そこで、ハンドラーは「検証 → ユースケースの呼び出し → 応答への対応づけ」だけにする。
- **`src/usecase/ports.ts`**：ユースケースが使うリポジトリと時計を、型（interface）として定義する。ユースケースは `db` を直接 import せず、この型だけに依存する。目的は、依存の向きを `db → usecase` にそろえることである。モックに差し替えるためではない（本書 §5.1）。
- **`src/contract/`**：API の入出力の形を、Zod のスキーマとして置く。API と画面が同じスキーマを使うことで、入出力の形のずれを型エラーにする。`api` の中に置くと、画面がサーバー側のコードまで読み込みうるため、独立させる。
- **`src/runtime/`**：現在時刻の取得など、Workers の実行環境に触れる処理を置く。`Date.now()` を呼んでよいのは、このフォルダだけとする。
- **`src/worker.ts`**：Workers の入口。`db` と `runtime` の実装をユースケースに渡して組み立て、HTTP（`fetch`）と Cron（`scheduled`）を受ける。依存の組み立てを 1 か所に集めるため、最上位に置く。PR #12 の `wrangler.toml.example` では入口を `src/api/index.ts` と仮置きしているので、初期構築のときにこちらへ合わせる。
- **`test/integration/`・`test/scenarios/`**：ローカルの D1 を使う結合テスト。`usecase` のテストは `db` の実装を組み立てる必要があり、`usecase` のフォルダに置くと依存の向きの禁止に触れる。そのため、ソースの横ではなく専用のフォルダに置く。

Web Push の送信（VAPID の署名と暗号化）は、`runtime` に置く（`src/runtime/push-sender.ts`）。

### 2.2 各層の責務

| 層 | 書くもの | 書かないもの |
| :--- | :--- | :--- |
| `domain` | 計算式、業務ルールの判定（例：精算を取り消せるか）、金額・日付・ID の型 | SQL、HTTP、現在時刻の取得、乱数、Zod |
| `usecase` | 手順（読む → 計算する → 書く）、手順の途中の失敗の判定、`ports.ts` の型 | 計算式、SQL、HTTP |
| `contract` | API の入出力の Zod スキーマ（数値は素の `number` のまま） | 業務ルール、ドメインの型への変換 |
| `db` | テーブル定義、`ports.ts` のリポジトリの実装、行からドメインの型への変換 | 計算（合計の集計 SQL は可。総スイープ額などの業務計算は不可） |
| `runtime` | 現在時刻・環境変数・Web Push など、Workers の機能を使う処理 | 業務ルール |
| `api` | 入力の検証、ドメインの型への変換、ユースケースの呼び出し、失敗から HTTP 応答への対応づけ | 計算式、手順、SQL |
| `web` | 表示と入力（中の分け方は本書 §2.5） | 計算式（表示する数値は API から受け取る） |

画面で計算をしないのは、同じ計算が API と画面の 2 か所に書かれ、片方だけ直す事故を防ぐためである。たとえば「実質あと使える額」も、画面では計算せず API の応答をそのまま表示する。

`contract` が数値を素の `number` のまま扱うのは、`contract` が画面にも読み込まれるためである。`contract` がドメインに依存すると、画面からドメインの計算を呼べてしまう。ドメインの型への変換は、`api` の入口で 1 回だけ行う。

### 2.3 依存の向き

矢印は「import してよい」を表す。表にない向きの import は禁止する。

```mermaid
flowchart LR
  worker[worker.ts] --> api
  worker --> usecase
  worker --> db
  worker --> runtime
  api --> usecase
  api --> domain
  api --> contract
  usecase --> domain
  db -. "ports.ts だけ" .-> usecase
  db --> domain
  runtime -. "ports.ts だけ" .-> usecase
  runtime --> domain
  web --> contract
  web -. "型だけ（app-type.ts）" .-> api
```

| import する側 ＼ される側 | `domain` | `usecase` | `contract` | `db` | `runtime` | `api` | `web` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `domain` | ― | ✕ | ✕ | ✕ | ✕ | ✕ | ✕ |
| `usecase` | ○ | ― | ✕ | ✕ | ✕ | ✕ | ✕ |
| `contract` | ✕ | ✕ | ― | ✕ | ✕ | ✕ | ✕ |
| `db` | ○ | `ports.ts` だけ | ✕ | ― | ✕ | ✕ | ✕ |
| `runtime` | ○ | `ports.ts` だけ | ✕ | ✕ | ― | ✕ | ✕ |
| `api` | ○ | ○ | ○ | ✕ | ✕ | ― | ✕ |
| `web` | ✕ | ✕ | ○ | ✕ | ✕ | `app-type.ts` だけ | ― |
| `worker.ts` | ○ | ○ | ✕ | ○ | ○ | ○ | ✕ |

どの層も `src/worker.ts` を import しない。`worker.ts` は依存を組み立てる側であり、組み立てられる側から参照されると循環するためである。

外部ライブラリの import も、層ごとに絞る。表にないもの（`node:*`・`cloudflare:*` を含む）は、すべて禁止する。

| 層 | import してよい外部ライブラリ |
| :--- | :--- |
| `domain`・`usecase` | `better-result` だけ |
| `contract` | `zod` だけ |
| `domain`・`contract`・`web/format` のテスト（`*.test.ts`） | その層の分に加えて、`vitest` と `fast-check` |
| `db` | `drizzle-orm`・`zod`・`better-result` |
| `runtime` | `better-result`・`@block65/webcrypto-web-push` |
| `api` | `hono`・`hono-openapi`・`zod`・`better-result` |
| `web` | `react`・`react-dom/client`・`hono/client`・`wouter`・`swr`。テストでは、さらに `vitest`・`@testing-library/react`。どのフォルダで何を使えるかは、本書 §2.5 で絞る |
| `test/` | 上の表に加えて、`vitest`・`fast-check`・`@cloudflare/vitest-plugin`・`@scalar/openapi-to-markdown` |

`runtime` に `@block65/webcrypto-web-push` を許すのは、Web Push の暗号化（RFC 8291）と VAPID の署名（RFC 8292）を、アプリで保守しないためである。このライブラリは、実行時の依存が `uint8array-extras` だけで、Workers の Web Crypto の上で動く。また、暗号化した送信要求を組み立てる処理と、実際の `fetch` を分けて呼べる。

禁止は「許すもの以外をすべて禁じる」形（ホワイトリスト）で書く。「禁じるものを並べる」形だと、並べ忘れたライブラリ（例：`node:crypto`）を素通りさせるためである。`usecase` のテストは `test/integration/` に置くので（本書 §2.1）、`usecase` のフォルダにはテストのファイルが無い。

画面が API の型を使うのは、Hono RPC で API の応答の型を画面に伝えるためである［architecture §2］。画面が読み込むのは、型だけを書いた `src/api/app-type.ts` に限る。`import type` は JavaScript に変換すると消えるので、サーバーのコードが画面に混ざることはない。

これらの禁止は、すべて Biome の lint で検出する（本書 §6）。

### 2.4 ファイルの分け方
- ファイル名は小文字のケバブケース（例：`total-sweep.ts`）にする。Biome の `useFilenamingConvention` で強制する。
- 1 ファイルには、1 つの概念（型とその操作）を置く。たとえば総スイープ額の計算と配分は、`settlement/total-sweep.ts` と `settlement/allocation.ts` に分ける。
- `domain` と `contract` のテストは、対象と同じフォルダに `*.test.ts` として置く（例：`settlement/total-sweep.test.ts`）。
- フォルダの中身をまとめて再エクスポートするだけの `index.ts`（バレルファイル）は作らない。定義元を追いにくくなり、循環 import の原因にもなるためである。
- 層の中では相対パスで import する（例：`../money/yen`）。パスの別名（`@/domain` など）は使わない。lint の import 禁止のパターンが、相対パスを前提に書かれているためである（本書 §6.2）。

### 2.5 画面（`web`）の中の分け方

画面の見た目は、使いながら何度も作り直す見込みである。見た目を変えるたびに API の呼び出しや入力の扱いまで触ると、表示を直しただけのつもりで精算の操作を壊しかねない。そこで `web` の中を、役割ごとに 4 つのフォルダと 1 つの CSS に分ける。UI の情報設計・デザインシステム・各画面の仕様は、[UI 設計書](ui-design.md) を正本とする。

```text
src/web/
├── main.tsx         # 入口。theme.css を読み込み、app を描画するだけ
├── app.tsx          # 画面の切り替え（ルーター）。screens を並べるだけ
├── theme.css        # 【デザインの値】色・余白・角丸・文字の大きさ。生の値を書いてよい唯一の場所
├── state/           # 【データと状態】API の呼び出し、ウィザードの進み具合、入力中の値。JSX を書かない
│   ├── api-client.ts  # hono/client のクライアントを作る唯一のファイル
│   └── <画面>/      # 例：settlement/use-settlement-wizard.ts
├── format/          # 【表示形式】金額・日付を文字列にする関数と、入力の文字列を数に読む関数
├── ui/              # 【見た目の部品】props を受け取って描くだけ。API を呼ばない
└── screens/         # 【つなぎ】state のフックを呼び、結果を ui の部品に渡すだけ。見た目を書かない
```

| フォルダ | 書くもの | 書かないもの |
| :--- | :--- | :--- |
| `state` | API の呼び出し、読み込み中・失敗の状態、ウィザードの段階、入力中の値、送信前の入力の読み取り | JSX、`className`、計算式 |
| `format` | 金額・日付の表示形式、入力の文字列を数に読む関数 | React、API の呼び出し |
| `ui` | 要素の並び、`className`、開閉・ホバーのような見た目だけの状態 | API の呼び出し、`contract` の型、業務の判定 |
| `screens` | フックの呼び出し、その結果から ui の props への詰め替え、読み込み中・失敗のときにどの部品を出すかの分岐 | HTML の要素、`className`、`style` |
| `theme.css` | Tailwind の `@theme` に書く色・余白・角丸・文字の大きさ | 部品ごとの見た目 |

状態をどこに置くかは、「その値が API に送る内容や、画面の切り替えに影響するか」で決める。影響するなら `state`、影響しないなら `ui` に置く。たとえば、精算ウィザードの今の段階や入力中の金額は `state` に置く。定期支出の行を折りたたむか開くかは `ui` に置く。

#### 依存の向き

表の読み方は、本書 §2.3 と同じである。表にない向きの import は禁止する。

| import する側 ＼ される側 | `state` | `format` | `ui` | `screens` | `contract` | `api/app-type.ts` | 外部ライブラリ |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `state` | ○ | ○ | ✕ | ✕ | ○ | ○ | `react`・`hono/client`・`swr` |
| `format` | ✕ | ○ | ✕ | ✕ | ✕ | ✕ | なし |
| `ui` | ✕ | ○ | ○ | ✕ | ✕ | ✕ | `react` |
| `screens` | ○ | ✕ | ○ | ○ | ✕ | ✕ | `react` |
| `app.tsx` | ✕ | ✕ | ✕ | ○ | ✕ | ✕ | `react`・`wouter` |
| `main.tsx` | ✕ | ✕ | ✕ | ✕ | ✕ | ✕ | `react`・`react-dom/client`。ほかに `./app` と `./theme.css` だけを import する |

- `ui` が `contract` の型を import しないのは、部品を API の形から切り離すためである。API の応答の形が変わっても、直すのは `screens` の詰め替えだけで済む。反対に、部品の見た目を作り直しても、API の呼び出しには触らない。
- `ui` は props だけで描けるので、偽のデータを渡して見た目を確かめる道具（Storybook など）を後から足せると思います。まだ足していない（本書 §3.3）。
- ルーター（`wouter`）を使うのは `app.tsx` だけとする。データ取得のライブラリ（`swr`）を使うのは `state` だけとする。`swr` は画面の根元に Provider を置かなくても動くので、`app.tsx` には Provider も、Provider に渡すクライアントを作るファイルも置かない。選んだ理由は本書 §3.3 に書く。
- 例外として、`screens` のテストと `app.tsx` のテスト（`app.test.tsx`）では `swr` を import してよい。テストどうしで `swr` のキャッシュを共有しないよう、`SWRConfig` で包むためである（本節の「テスト」）。
- `Date` を使ってよいのは、`web` の中では `format/date.ts` だけとする（本書 §4.5）。テストのファイルも例外にしない。
- フォルダごとの lint の設定は、`src/web/**` 全体の設定を置き換える（本書 §6.1）。そのため、フォルダごとの設定を書き換えるときは、本書 §2.3 の層の禁止（`domain`・`usecase`・`db`・`runtime`・`api`（`app-type.ts` を除く）・`worker`）を、各フォルダの設定に漏れなく書き直す。各フォルダのテスト（`*.test.ts`・`*.test.tsx`）にも、テスト用の設定を別に置く。テストの設定で外部ライブラリを足すときも、本番のコードの設定は緩めない。

#### デザインの値

- 色・余白・角丸・文字の大きさは、`theme.css` の `@theme` に、意味の名前で書く（例：`--color-primary`・`--color-danger`・`--color-surface`）。部品は `bg-primary` のように、その名前のクラスだけを使う。
- `theme.css` では、`@import "tailwindcss";` の後に置く `@theme { ... }` の中の先頭に `--color-*: initial;` を書き、Tailwind の既定の色（`bg-red-500`・`text-white` など）を消す。`@theme` の外に書いても効かない。手元の Tailwind 4.3.5 で、次のように書くと既定の色のクラスが CSS に出力されないことを確認した。

  ```css
  @import "tailwindcss";

  @theme {
    --color-*: initial;
    --color-primary: oklch(0.55 0.15 250);
    --color-danger: oklch(0.55 0.2 25);
  }
  ```
- 部品に、生の値を書かない。生の値とは、色の値（`#ff0000`・`rgb(...)`・`oklch(...)`）、Tailwind の任意の値（`text-[13px]`・`bg-[#123]`・`[mask-type:luminance]`）、既定の色の名前（`bg-red-500`・`text-white`）である。
- `style` 属性を書かない。見た目はクラスだけで指定する。
- CSS のファイルは `theme.css` の 1 つだけにする。

色を変えたいときは `theme.css` の 1 行を直せば、すべての部品に反映される。たとえば「危険」の色を赤から朱色に変えるとき、部品のファイルは開かない。

#### 金額・日付の表示形式

金額と日付を文字列にする処理は、`format/` に 1 か所だけ置く。

- `format/yen.ts`：円の整数を表示の文字列にする。形式は `12,345円`、負の数は `-12,345円` とする（`Intl.NumberFormat("ja-JP")` の出力に「円」を付ける）。実質あと使える額や総スイープ額は負になりうるので［要件 §5.1・§5.3］、負の数の形式も決めておく。`-0` は `0円` と表示する（`Intl.NumberFormat` は `-0` を `-0` と出力するため、関数の中で `0` に直し、テストでも確かめる）。
- `format/date.ts`：暦日を表示の文字列にする（例：`12月25日(金)`）。曜日は、`Date.UTC` で作った値の `getUTCDay()` で求める。現在時刻は読まない（本書 §4.5）。
- 入力の文字列を円の整数に読む関数も、`format/yen.ts` に置く（例：`"12,345"` → `12345`）。読めない文字列は数にせず、読めなかったことを返す。

この置き場所にした理由は、次の 2 つである。

- 表示形式は、見た目の一部である。`12,345円` を `¥12,345` に変えるのは、デザインの変更にあたる。そこで `ui` が数のまま受け取り、`format` の関数で文字列にする。負の数を赤い文字にするような、数の見せ方も `ui` が決める。
- API の応答には、数のまま入れる。文字列にして返すと、画面が数として比べたり送り返したりできなくなる。`contract` が数値を素の `number` で扱うこと（本書 §2.2）とも合う。

表示形式を変えても、計算の結果は変わらない。円は整数なので、表示のときに丸めることもない。

一方、警告を出すかどうかは業務の判定であり、`ui` には書かない。たとえば「枠を超えたら警告を出す」「精算時期ですと表示する」の判定は `domain` で行い、API の応答に判定の結果（例：枠を超えたかどうか）として入れる（本書 §2.2）。`ui` は、その結果を受け取って警告の部品を出すだけにする。数の符号で文字の色を変えるのは見せ方、警告の文を出すのは判定、と分ける。

#### テスト

`format` のテストは、対象の横に `*.test.ts` として置き、行・分岐カバレッジ 100% を CI で強制する（本書 §5.1）。

`ui`・`state`・`screens` のテストは、Testing Library（`@testing-library/react`）で書き、対象の横に `*.test.ts`・`*.test.tsx` として置く。Vitest の `web` プロジェクトが、jsdom の上で動かす。フォルダごとに確かめることは次のとおりである。

| フォルダ | 確かめること | 書き方 | 例 |
| :--- | :--- | :--- | :--- |
| `ui` | props に応じた表示の分かれ方と、操作したときにコールバックが呼ばれること | `render` で props だけを渡して描く。API も `state` も呼ばない | `src/web/ui/expense-form-view.test.tsx` |
| `state` | 入力の検証、状態の移り変わり、API の呼び出し方 | `renderHook` と `act` でフックだけを動かす。`fetch` は `vi.stubGlobal` で差し替える | `src/web/state/dashboard/use-expense-form.test.ts` |
| `screens` | `state` と `ui` をつないだ、操作の流れ | `render` で描き、`fireEvent` で操作し、`screen` で結果を探す。`fetch` は `vi.stubGlobal` で差し替える | `src/web/screens/dashboard-screen.test.tsx` |

テストを書くときは、次の 2 点を守る。

- 各テストのファイルで、`afterEach` に `cleanup()` を書く。Vitest の `globals: true` を使っていないので、Testing Library が描いたものを自動では片付けないためである。`fetch` を差し替えたファイルでは、`vi.unstubAllGlobals()` も呼ぶ。
- `swr` を使うフックを通る画面をテストするときは、`<SWRConfig value={{ provider: () => new Map() }}>` で包む。包まないと、前のテストで取得したデータがキャッシュに残り、次のテストの結果を変えてしまう。

## 3. ライブラリの選定

版は 2026-12-04 時点の npm の `latest` である。初期構築では、この版を `package.json` に固定（`^` や `~` を付けない）して入れ、`package-lock.json` をコミットする。

### 3.1 採用するもの

| 用途 | 採用 | 版 | 理由 |
| :--- | :--- | :--- | :--- |
| 言語 | TypeScript | 7.0.2 | 2026-07-08 公開の 7.0 系。本書 §4.8 の厳格な設定で型検査できることを手元で確認済み |
| Web フレームワーク | Hono | 4.13.23 | 既定どおり［architecture §1］。Workers で動き、RPC で応答の型を画面へ渡せる |
| 入力の検証と API の定義 | Zod ＋ `hono-openapi` | 4.6.7 ／ 1.6.0 | スキーマから TS の型を作れるので、型・検証・ドキュメントが 1 か所で済む。`hono-openapi` の `validator` は、検証に使うスキーマから OpenAPI（`docs/generated/api/`）も作る。Hono RPC の型も保てる |
| Worker のビルドを通すための依存 | `zod-to-json-schema` | 3.25.2 | 実行時には使わない。`hono-openapi` が使う `@standard-community/standard-json` が、Zod 3 向けにこのパッケージを動的に import する。無いと、wrangler（esbuild）が解決できずに Worker のビルドが失敗する。テストと `vite build` では失敗しないので、外すときは `wrangler deploy --dry-run` で確かめる |
| API の定義の Markdown | `@scalar/openapi-to-markdown`（開発用） | 1.8.2 | OpenAPI を GitHub で読める Markdown にする。例の生成を止められる（`schemaReferences` の `linked`）ので、日付で生成物が変わらない |
| DB の表定義の生成 | tbls（npm の依存ではなく、CI でリリースのアーカイブを入れる） | 1.94.4 | `migrations/` を当てた SQLite から、列・制約・インデックス・ER 図を Markdown（`docs/generated/db/`）にする。`tbls lint` で表と列の説明の書き忘れを、`tbls diff` で生成物とのずれを検出できる。CI はアーカイブを SHA-256 で照合してから使う。版が違うと出力の書式が変わるので、手元も同じ版にそろえる（[コードから生成した文書](generated/README.md)） |
| D1 へのアクセス | Drizzle ORM ＋ drizzle-kit | 0.45.4 ／ 0.31.11 | 既定どおり。1.0 は RC のため、安定版を使う（本書 §3.3） |
| Result 型 | better-result | 3.0.1 | Rust の Result に最も近い（本書 §3.3） |
| テスト | Vitest ＋ `@vitest/coverage-istanbul` | 5.1.2 ／ 5.1.2 | 既定どおり。カバレッジの下限を CI で強制する。Workers 上のテストは V8 のカバレッジに対応せず、Istanbul を使うよう公式に案内されている（[Known issues](https://developers.cloudflare.com/workers/testing/vitest-integration/known-issues/)）。Node.js 側も同じ方式にそろえる |
| Workers 上のテスト | `@cloudflare/vitest-plugin` | 1.10.3 | 旧 `@cloudflare/vitest-pool-workers`（2026-08 に改名）。本物の Workers ランタイムとローカルの D1 でテストできる。Vitest 4.1 以上・5 に対応 |
| 性質ベースのテスト | fast-check | 4.11.0 | 「どんな入力でも、追加返済＋貯金＝総スイープ額」のような性質を、ランダムな入力で確かめる（本書 §5.2） |
| ミューテーションテスト | Stryker（`@stryker-mutator/core` ＋ `@stryker-mutator/vitest-runner`） | 10.1.1 | コードをわざと壊し（例：`<` を `<=` に変える）、テストが落ちるかを確かめる。Vitest 5 で動くことを手元で確認済み |
| lint とフォーマット | Biome | 2.6.10 | 既定どおり。層ごとの import 禁止、型情報を使う検査、独自ルール（GritQL プラグイン）を書ける（本書 §6） |
| 日付 | 使わない（自作の `PlainDate`） | ― | JST 固定で夏時間がないので、暦日の計算だけで足りる（本書 §4.5） |
| 画面 | React ＋ Vite ＋ Tailwind CSS | 19.3.1 ／ 8.4.1 ／ ― | 既定どおり |
| Web Push の暗号化と署名 | `@block65/webcrypto-web-push` | 2.0.0 | Workers の Web Crypto だけで、RFC 8291 の暗号化（`aes128gcm`）と RFC 8292 の VAPID 署名ができる（本書 §2.3） |
| 画面の切り替え（ルーター） | wouter | 3.13.0 | 軽く、この規模の画面には機能が足りる（本書 §3.3）。2026-12-10 の段階 5 の着手時（PR #64）に選んだ |
| データ取得 | swr | 2.5.1 | 画面の根元に Provider を置かずに使え、`state` の中で完結する（本書 §3.3）。PR #64 で選んだ |
| 画面のテスト | `@testing-library/react` ＋ jsdom | 16.3.3 ／ 31.1.0 | `ui`・`state`・`screens` のテストを Node.js の上で動かす（本書 §2.5・§3.3）。PR #64 で選んだ |

### 3.2 採用しないもの
- **依存関係の検査ツール（dependency-cruiser など）**：層の import 禁止は Biome だけで書けることを手元で確認したため、ツールを増やさない。
- **日付ライブラリ（date-fns・Day.js など）と Temporal**：JST は UTC+9 で夏時間がない。そのため、時刻から JST の日付を出すには 9 時間を足すだけでよい。Temporal が Workers で使えるかは確かめていない（本書 §8）。
- **モックのライブラリ**：ドメインは純粋なので、モックが要らない。ユースケースは、本物のリポジトリとローカルの D1 でテストする（本書 §5.1）。

### 3.3 選定の理由

#### Result 型：better-result
Rust の Result の便利さを 4 つに分けて、候補を比べた。

| Rust の便利さ | 自作（判別共用体） | neverthrow | better-result |
| :--- | :--- | :--- | :--- |
| `?` で失敗を即 return | `if (!r.ok) return r;` を毎回書く | `safeTry` で近い書き方ができる | `Result.gen` と `yield*` で書ける |
| `map`・`and_then`・`unwrap_or` | ない | ある | ある |
| `match` で両方の場合を書かせる | `if` で分ける | `match` がある | `r.match({ ok, err })` がある |
| `#[must_use]`（戻り値の無視を警告） | ない | ESLint のプラグインがある（Biome では使えない） | ない |

- 事実：neverthrow の最新は 8.2.0（2025-02-21 公開）で、以後 1 年 9 か月リリースがない。better-result は 3.0.1（2026-08 公開）が最新である。
- 手元で better-result 3.0.1 を TS 7.0.2 で型検査し、実行した。`Result.gen` の中の `yield*` が、失敗した時点で関数を抜けることを確かめた。

採用にあたり、次を約束する。

- `.unwrap()` は失敗時に例外を投げるので、`domain` と `usecase` では禁止する（本書 §6）。テストでは使ってよい。
- better-result の `TaggedError` は `class ... extends` で書くので使わない。失敗の種類は判別共用体で書く（本書 §4.4）。
- `#[must_use]` に相当する検査はない。Result を受け取って捨てるミスは、レビューで見る（本書 §6.3）。
- テストでは、`expect(r).toEqual(Result.ok(x))` のように Result をそのまま比べてよい。better-result の `Ok`・`Err` は `yield*` のために反復可能で、Vitest の `toEqual` は反復可能な値を中身の列として比べてしまう。そこで `vitest.setup.ts` で、成功か失敗かと中身だけで比べるよう Vitest に教えている（初期構築で確認）。

#### ルーターとデータ取得：wouter と swr

このアプリは個人用で、画面は 7 つほどである。そこで、機能の多さより、軽さと、本書 §2.5 のフォルダの分け方に収まることを重く見た。2026-12-10 に、次の候補を比べた（PR #64）。

| 用途 | 候補 | 特徴 | 採否 |
| :--- | :--- | :--- | :--- |
| ルーター | **wouter** | 約 2 KB と軽い。フック中心で、`Switch`・`Route`・`useLocation` があれば足りる | 採用 |
| ルーター | react-router | 事実上の標準だが、機能が厚い。データを読む `loader`・`action` の仕組みが、`state` と Hono RPC の役割と重なる | 不採用 |
| ルーター | `@tanstack/react-router` | 型の安全なルーティングは強いが、ルートの生成や設定を覚えて保つ手間が大きい | 不採用 |
| データ取得 | **swr** | 軽い。`useSWR` と `mutate` で、支出の記録・振替のチェック・ウィザードの再開のあとの読み直しを短く書ける。画面の根元に Provider を置かなくてよい | 採用 |
| データ取得 | `@tanstack/react-query` | 機能は多いが、`QueryClientProvider` と、クライアントを作るファイルを `app.tsx` の側に置く必要がある | 不採用 |
| データ取得 | 自前の `useState` ＋ `useEffect` | 依存が増えない。ただし画面が増えると、キャッシュの共有や読み直しを、フックごとに書くことになる | 不採用 |

swr を選んだ一番の理由は、Provider が要らないことである。TanStack Query では、`app.tsx` に Provider を置き、そのクライアントを作るファイルを `state` に置くことになる。swr ならデータ取得が `state` の中で閉じ、`app.tsx` は `react` と `wouter` と `screens` だけを読めばよい（本書 §2.5）。

React 19 と TS 7.0.2 で、`wouter`（`Route`・`Switch`・`useLocation`）と `swr`（`useSWR`・`SWRConfig`）を使うコードが型エラーなく通ることを、PR #64 で確かめた。

#### 画面のテスト：Testing Library と jsdom

`ui`・`state`・`screens` のテストには、`@testing-library/react` を使い、jsdom の上で動かす（書き方は本書 §2.5 の「テスト」）。Storybook のような部品のカタログ用の道具は、まだ入れていない。入れるかどうかは後で決める（Issue #62）。

#### Drizzle：安定版 0.45
- 事実：1.0 は 2026-11-20 の RC 6 が最新で、その RC 6 でもマイグレーションに破壊的な変更が入っている。
- RC の破壊的変更に追従するより、安定版で始めるほうが誤りが少ないと思います。
- DB へのアクセスは `src/db/` に閉じるので、1.0 への移行が必要になっても、影響はこのフォルダとマイグレーションに限られる。

#### TypeScript：7.0
- 事実：7.0.2 が npm の `latest` であり、2026-07-08 に公開された。
- 手元で、本書 §4.8 の設定（`erasableSyntaxOnly` を含む）で、Hono・Zod・better-result を使うコードを型検査できることを確認した。
- TS の内部 API に依存するツールが、7.0 に対応していない可能性があります。初期構築で問題が出たら 6.0 系に戻し、その理由を本書に記録する。
- 初期構築（2026-12-05）で、Stryker 10.1.1 が TS の API（`ts.parseConfigFileTextToJson`）を呼んで失敗した。Stryker が作業用のコピーで `tsconfig.json` の相対パスを書き換えるための処理で、TS 7 にはこの API がない。このリポジトリの `tsconfig.json` には書き換える相対パス（`extends`・`references`）がないので、`stryker.config.json` の `ignorePatterns` で `tsconfig.json` をコピーから外して回避した。Vitest（Vite）は `tsconfig.json` がなくても TS を変換できる。

## 4. コーディング規約

### 4.1 値には専用の型を付ける

素の `number` で円や ID を表すと、意味の違う値を混ぜても型検査は何も言わない。そこで、次の型を定義する。

| 型 | 意味 | 作れる値 | 置き場所 |
| :--- | :--- | :--- | :--- |
| `Yen` | 符号付きの円 | 安全な整数（`Number.isSafeInteger`）。総スイープ額・未記録分・来月補充額など | `domain/money/` |
| `NonNegativeYen` | 0 以上の円 | 給料・実残高・変動費枠など［要件 §6 金額の制約］ | 同上 |
| `PositiveYen` | 1 以上の円 | ショートカットの支出額・年額など［要件 §6 金額の制約］ | 同上 |
| `BoundedYen` | 合計の上限（1兆円）以下の、0 以上の円 | 入力の値と 1 サイクルの合計。精算・ダッシュボードの入力［要件 §6 合計の上限、domain-design §1.2］ | 同上 |
| `RatioBp` | 比率（ベーシスポイント） | 0〜10000 の整数。10000 が 100%［schema §1.3］ | 同上 |
| `PlainDate` | JST の暦日 | 実在する日付だけ（2 月 30 日は作れない） | `domain/calendar/` |
| `Instant` | 時刻 | UNIX エポックからのミリ秒（整数） | 同上 |
| `CycleId` など | 各テーブルの ID | 1 以上の整数 | `domain/ids.ts` |

これらは Branded Type（中身は `number` だが、型検査上は別物として扱う型）で作る［architecture §3.2］。class にしないのは、`===` で比べられ、JSON や DB との受け渡しで変換が要らないためである。

```ts
// src/domain/money/yen.ts（イメージ）
declare const yenBrand: unique symbol;
export type Yen = number & { readonly [yenBrand]: true };

declare const nonNegativeBrand: unique symbol;
export type NonNegativeYen = Yen & { readonly [nonNegativeBrand]: true };

export const Yen = {
  of(n: number): Result<Yen, YenError> { /* 安全な整数か確かめてから作る */ },
  nonNegative(n: number): Result<NonNegativeYen, YenError> { /* ... */ },
  add(a: Yen, b: Yen): Yen { /* ... */ },
  sum(values: readonly Yen[]): Yen { /* ... */ },
  floorMulBp(a: NonNegativeYen, ratio: RatioBp): NonNegativeYen { /* floor(a × bp ÷ 10000) */ },
};
```

この型で、次のことが型エラーになる。手元で TS 7.0.2 で確認済みである。

```ts
const total: Yen = a + b;         // 型エラー：Yen + Yen は number になる。Yen.add(a, b) を使う
const salary: NonNegativeYen = y; // 型エラー：符号付きの円は、0 以上の円として使えない
const signed: Yen = salary;       // OK：0 以上の円は、符号付きの円として使える
```

- 円の演算は、`Yen` の関数だけで行う。`+`・`-`・`*`・`/` の結果は `number` になり、`Yen` に入れると型エラーになる。
- 足し算・引き算・合計（`Yen.add`・`sub`・`sum` など）は、結果が安全な整数の範囲を超えると `Result` の失敗（`OutOfSafeRange`）を返す。入力 1 件ごとの上限（1億円）は、何件も足した結果が範囲に収まる保証にならないためである。
- 失敗させたくない計算（精算・ダッシュボード）は、`BoundedYen` を最大 7 個足し引きする `Yen.linear` で書く。項の数は型（`BoundedTerms`）で 7 個までに限るので、結果は必ず安全な整数に収まり、`Result` を返さない（domain-design §1.2）。
- Branded Type の値を作る関数の中だけは、`number` を `Yen` とみなす型アサーション（`as`）を使ってよい。例外は `domain/money/`・`domain/calendar/`・`domain/ids.ts`・`domain/non-empty-text.ts` に限り、lint で強制する（本書 §6）。`as` の前の検査が正しいかは型検査では分からないので、性質ベースのテストとミューテーションテストで確かめる。
- これらのファイルの中では、検査をせずに `as` するだけの関数を足しても lint が通る。そこで、これらのファイルの追加・変更・削除には、フィンガープリントの一覧（`.github/scripts/assertion-exempt-files.sha256`）の更新が要るようにする（本書 §6.1）。一覧の更新は機械検査の構成の変更なので、その PR は別のセッションのレビューを受ける（AGENTS.md §5.2）。レビューでは次の 2 点を見る。
  - 新しい `as` の前に、型が表す性質を確かめる検査があるか。検査がないなら、入力の型だけから結果の性質が言えるか（例：安全な整数を 0 から引いた値は安全な整数）。
  - 既存の関数の入力の型を広げて、出力の型の保証を崩していないか。

### 4.2 不変のデータと、新しい値を返すメソッド

`domain` と `usecase` では、一度作った値を書き換えない。

- データの形は `type` で書き、すべてのプロパティに `readonly` を付ける。配列は `readonly T[]` にする。
- 変数は `const` だけを使う。`let` は lint で禁止する。
- 配列を書き換えるメソッド（`push`・`pop`・`shift`・`unshift`・`splice`・`sort`・`reverse`・`fill`・`copyWithin`）を使わない。代わりに、新しい配列を返す `toSorted`・`toReversed`・`toSpliced`・`with`・`concat`・スプレッド構文（`[...xs, x]`）を使う。
- `delete` でプロパティを消さない。
- 振る舞いを持たせたいもの（サイクル・精算の下書きなど）は、次の約束を守る class にしてよい。
  - コンストラクターは `private` にし、生成は `static` の関数で行う。検証が要るなら `Result` を返す。
  - フィールドはすべて `readonly` で宣言する。
  - 「変更」するメソッドは、自分を書き換えず、新しいインスタンスを返す。
  - `extends`（継承）を使わない。共通の性質は `type` や `interface` で表す。
  - コンストラクターの引数にアクセス修飾子を付けてフィールドを宣言する書き方（パラメータープロパティ）は使わない。`erasableSyntaxOnly` で型エラーになる（本書 §4.8）。
  - 「検証を通った値だけ」を表す class（例：精算の `ReadySettlement`）には、`#` で始まる private フィールドを 1 つ持たせる。TS は型を構造で比べるので、`private` コンストラクターだけでは、同じ形のオブジェクトリテラルを代入できてしまう。手元で確認済みである。

```ts
// src/domain/settlement/ready-settlement.ts（イメージ。型の全体は domain-design §3.5）
export class ReadySettlement {
  readonly salary: NonNegativeYen;
  readonly debitActualBalance: NonNegativeYen;
  // ほかのフィールドも、すべて readonly
  readonly #validated = true; // 同じ形のオブジェクトリテラルを代入できなくする

  private constructor(salary: NonNegativeYen, debitActualBalance: NonNegativeYen) {
    this.salary = salary;
    this.debitActualBalance = debitActualBalance;
  }

  // 作れるのはこの関数だけ。足りない入力は、最初の 1 つで止めずにすべて返す
  static validateForCompletion(
    draft: SettlementDraft,
    /* ... */
  ): Result<ReadySettlement, readonly CompletionError[]> {
    /* ... throw しない */
  }

  // 「変更」するメソッドを持たせるなら、自分を書き換えず新しいインスタンスを返す
}
```

ドメインの class のインスタンスは、そのまま API の応答にしない。応答の形は `contract` のスキーマに合わせて、`api` で詰め替える。class のまま JSON にすると、メソッドが消えて別の形になるためである。

### 4.3 失敗は例外ではなく Result で返す

`domain` と `usecase` では `throw` を使わない［architecture §3.1］。失敗しうる関数は、better-result の `Result` を返す。

```ts
import { Result } from "better-result";

// Rust の ? にあたる書き方（domain-design §3.2 のショートカットの支出）
export const resolveShortcutExpense = (
  input: ShortcutExpenseInput,
  settings: ShortcutSettings,
  categories: readonly Category[],
): Result<NewExpense, ShortcutError> =>
  Result.gen(function* () {
    const categoryId = yield* chooseCategory(input, settings);          // 失敗ならここで抜ける
    const category = yield* findActiveCategory(categories, categoryId); // 同上
    return Result.ok(newExpense(input, category));
  });

// 呼び出し側は、成功と失敗の両方を書く
result.match({
  ok: (value) => /* ... */,
  err: (error) => /* ... */,
});
```

`Result.gen` は、最初の失敗で抜ける。失敗をすべて集めたいとき（精算の完了前の検証など）は、各検査の結果を配列に集めてから 1 つの `Result` にまとめる。

- `.unwrap()` を使わない。値を取り出すときは、`Result.gen` の `yield*`、`match`、`unwrapOr` のどれかを使う。
- 失敗した Result を受け取ったら、必ず呼び出し元へ返すか、`match` で処理する。黙って捨てない。

### 4.4 失敗の種類と、状態の分岐

失敗の種類は、`type` フィールドを持つオブジェクトの判別共用体で書く。

```ts
export type CompletionError =
  | { readonly type: "SalaryMissing" }
  | { readonly type: "DebitBalanceStale" }      // 実残高の入力後にデビット支出が変わった［schema §4.4］
  | { readonly type: "ExternalTotalChanged"; readonly latest: NonNegativeYen };
```

失敗の種類や状態（例：定期支出の発生パターン）で処理を分けるときは、次の約束を守る。

- `switch` を使い、`default` 節を書かない。すべての場合を `case` で書く。この約束は `domain`・`usecase` に限らず、`src/` 全体に適用する。
- 網羅していないと、Biome の `useExhaustiveSwitchCases` がエラーにする。オプション `requireExplicitCase: true` を付け、`default` があっても、`case` で書いていない種類があればエラーにする。どちらも手元で確認済みである。
- `default` を禁止するのは、`default` があると、新しい種類を足しても `default` に吸い込まれ、検査をすり抜けるためである。たとえば `api` で失敗の種類を HTTP 応答に対応づけるとき、`default: return 500` があると、新しい想定内の失敗が黙って 500 になる。

この約束は、architecture §3.2 の「`default` 節で `never` の網羅性検査をする」を置き換える。`never` による検査は、`default` 節に正しく書いて初めて効く。書き忘れても、機械は検出できない。

`domain` と `usecase` の外では、次のように使い分ける。

- **想定内の失敗**（入力の不備、業務ルール違反）：`Result` で受け取り、`api` で HTTP 応答（400・409 など）に対応づける。対応づけも、`default` なしの `switch` で書く。
- **想定外の失敗**（D1 に接続できない、など）：例外のままにし、Hono の `onError` で 500 にまとめて返す。

### 4.5 時刻と乱数は引数で受け取る

`domain` と `usecase` は、現在時刻・乱数・UUID を自分で作らない。

- `domain` の関数は、今日の日付や時刻を引数で受け取る。
- `usecase` は、`ports.ts` の `Clock`（`now(): Instant`）を受け取って時刻を読む。
- `Clock` の実装（`Date.now()` を呼ぶ処理）は、`src/runtime/clock.ts` だけに置く。

```ts
// ✕ ドメインの中で現在時刻を読む（テストのたびに結果が変わる）
function daysUntilTarget(): number { const today = new Date(); /* ... */ }

// ○ 今日の日付を引数で受け取る（テストで任意の日付を渡せる）
function daysUntilTarget(today: PlainDate, target: PlainDate): number { /* ... */ }
```

日付の計算は、自作の `PlainDate`（`src/domain/calendar/plain-date.ts`）で行う。

- JST（`Asia/Tokyo`）は UTC+9 で夏時間がない。そのため、`Instant` に 9 時間を足せば JST の日付になる。
- 中身の計算には、JavaScript の `Date.UTC`、エポックミリ秒を渡す `new Date(ms)`、`getUTC*` を使ってよい。これらは現在時刻を読まない、ただの計算だからである。
- 引数なしの `new Date()` と `Date.now()` は現在時刻を読むので、`src/runtime/` の外では禁止する。
- `Date` を使ってよいのは、`plain-date.ts`、`domain` のテスト（`Date.UTC` との突き合わせに使う）、`src/runtime/`、および画面の曜日の表示に使う `src/web/format/date.ts`（本書 §2.5）だけとする。`plain-date.ts` で許すのは `Date` だけで、`crypto`・`globalThis` は禁止のままにする（本書 §6 で強制する）。

### 4.6 入口で検証し、ドメインの型に変換する

`api` のハンドラーは、次の 3 つだけを行う。

1. `contract` のスキーマで入力を検証する（`hono-openapi` の `validator`）。検証に通らなければ 400 を返す。あわせて `documented`（`src/api/openapi.ts`）で、成功の応答の形を宣言する。
2. 検証済みの値をドメインの型（`PositiveYen` など）に変換し、ユースケースを呼ぶ。
3. ユースケースの結果を、`contract` の形に詰め替えて返す。失敗は HTTP 応答に対応づける。

`contract` のスキーマは、次を守る。

- オブジェクトは `z.strictObject` で書き、知らないキーを含む入力を拒む。キーの綴り間違い（例：`ammount`）を、黙って無視しないためである。
- 金額には上限（1億円）を設ける［要件 §6 金額の制約］。

DB から読んだ行も、信用せずに検証してからドメインの型に変換する［schema §9］。

### 4.7 名前

コードの識別子は英語にする。要件の用語とコードの名前の対応は、次の表に従う。列名は [DBスキーマ](schema.md) に合わせ、`snake_case` を `camelCase` に変える。

| 要件の用語 | コードの名前 |
| :--- | :--- |
| 精算サイクル | `Cycle` |
| 精算 ／ 精算の下書き | `Settlement` ／ `SettlementDraft` |
| 支出 ／ 使ったポイント | `Expense` ／ `pointsUsed` |
| 予算の枠（平日型・期間型） | `BudgetBox`（`"weekday"`・`"period"`） |
| クレジットカード | `Card` |
| 定期支出 ／ 臨時固定費 | `RecurringCost` ／ `AdhocCost` |
| 発生パターン（毎月定額・年払い積立・毎月変動・不定期） | `RecurringCostKind`（`"fixed"`・`"annual_reserve"`・`"variable"`・`"occasional"`） |
| 定期支出の区分 | `CostGroup`（フィールド名は列名どおり `costGroup`） |
| 年払いの年額 | `annualAmount`（列は `recurring_costs.amount` を発生パターンで共用するが、型では意味ごとに名前を分ける） |
| 変動費の枠 | `variableBudget` |
| 引き落とし日 | `chargeDay` |
| 残高を写す場所 ／ 写した残高 | `BalancePlace` ／ `Balances` |
| 正味残高 ／ 見込みの正味残高 ／ 記録漏れ | `netBalance` ／ `expectedNetBalance` ／ `unrecordedAmount` |
| 期間中に引き落とされた定期支出 ／ 前回の外への振替 | `chargedCostTotal` ／ `previousOutflow` |
| 出入りから出したスイープ額 ／ メイン口座に必要な額 | `flowSweep` ／ `mainRequired` |
| 総スイープ額 | `totalSweep` |
| デビット口座への来月補充額 | `debitRefill` |
| 追加返済 ／ 貯金 | `extraRepayment` ／ `savings` |
| 今週の枠 | `weekAllowance` |
| 精算目安日 ／ 給料月 | `settlementTargetDate` ／ `payMonth` |

- 型と class は `PascalCase`、関数と変数は `camelCase` にする。
- 列挙値の文字列は、DB の値（`snake_case`）をそのまま使う。DB とコードで書き方を変えると、変換の処理と、その誤りが生まれるためである。
- 表にない用語を足すときは、同じ PR でこの表に追記する。

### 4.8 tsconfig.json

次をすべて有効にする。上の 3 つは architecture §3.2 の既定である。

| 設定 | 防ぐ誤り |
| :--- | :--- |
| `strict` | `null` の見落とし、暗黙の `any` など |
| `noUncheckedIndexedAccess` | 配列の範囲外アクセス |
| `exactOptionalPropertyTypes` | 「省略」と「`undefined` を入れた」の混同 |
| `noImplicitReturns` | 一部の分岐で値を返し忘れる |
| `noFallthroughCasesInSwitch` | `case` の `return` 忘れで、次の `case` に落ちる |
| `noImplicitOverride` | 意図しないメソッドの上書き |
| `noPropertyAccessFromIndexSignature` | 存在が保証されないキーを `.` で読む |
| `noUnusedLocals`・`noUnusedParameters` | 使われない変数や引数（計算に使い忘れた値の兆候） |
| `allowUnreachableCode: false`・`allowUnusedLabels: false` | 到達しないコード |
| `erasableSyntaxOnly` | `enum`・`namespace`・パラメータープロパティ。型を消すだけで JavaScript になる書き方に限る |
| `verbatimModuleSyntax`・`isolatedModules` | 型だけの import を `import type` で書き忘れる |

`erasableSyntaxOnly` でパラメータープロパティが型エラーになることは、手元で確認済みである。

### 4.9 その他
- **`default export` を使わない**：名前付きの export だけにする。名前を変えて import できてしまい、検索しにくくなるためである。Workers の入口（`src/worker.ts`）だけは、Workers の決まりで `default export` が要るので例外とする。
- **`async` 関数の戻り値を放置しない**：`await` するか、戻り値として返す。Biome の `noFloatingPromises` で強制する。
- **コメントには「なぜ」を書く**：コードを読めば分かる「何をしているか」は書かない。計算式には、要件の節番号を添える（例：`// 要件 §6 変動費の余り`）。
- **`util.ts`・`helper.ts`・`common.ts` を作らない**［AGENTS.md §2］。置き場所に迷ったら相談する。
- **抑制コメント**（`biome-ignore`・`@ts-expect-error`・`@ts-ignore`・`Stryker disable`）は、`domain` と `usecase` で使わない。例外は本書 §5.2 の「等価な変異」の除外だけとし、理由をコメントに書く。

## 5. テストの書き方

### 5.1 層ごとの棲み分け

| 対象 | テストの種類 | 置き場所 | 実行環境 | 確かめること | CI で強制する下限 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `domain` | 単体テスト（例＋性質）、ミューテーションテスト | 対象の横（`*.test.ts`） | Node.js | 計算式と業務ルール | 行・分岐カバレッジ 100%、変異スコア 100% |
| `contract` | 単体テスト、ミューテーションテスト | 対象の横 | Node.js | 受け付ける入力・拒む入力の境界（例：金額 0・小数・未知のキーは拒む） | 行・分岐カバレッジ 100%、変異スコア 100% |
| `db`・`usecase` | 結合テスト | `test/integration/` | Workers ＋ ローカルの D1 | 行とドメインの型の変換、`CHECK` 制約、トリガー［schema §8 Q1］、手順の途中の失敗 | 行・分岐カバレッジ 100%（本書 §8 の確認が前提） |
| `api` | 結合テスト（シナリオ） | `test/scenarios/` | Workers ＋ ローカルの D1 | 複数の API 呼び出しをまたぐ流れ（本書 §5.3） | 本書 §5.3 のシナリオがすべてある |
| `web/format` | 単体テスト | 対象の横 | Node.js | 金額・日付の表示形式と、入力の読み取りの境界（例：負の数、`"1,000"`、読めない文字列） | 行・分岐カバレッジ 100% |
| `web/ui`・`web/state`・`web/screens` | 部品・フック・画面のテスト（Testing Library） | 対象の横（`*.test.ts`・`*.test.tsx`） | Node.js ＋ jsdom | 表示の分かれ方、状態の移り変わり、操作の流れ（本書 §2.5 の「テスト」） | なし（カバレッジの対象に入れていない） |

- 業務計算のテストは `domain` にだけ書く［AGENTS.md §2］。`usecase` や `api` のテストで計算結果の正しさを細かく確かめると、同じことを 2 か所でテストすることになる。
- `usecase` は、`ports.ts` の型をモックで差し替えず、本物のリポジトリとローカルの D1 でテストする。モックは DB のトリガーや `CHECK` 制約を再現しないので、モックで通ったテストは本番の動きを保証しないためである。
- Vitest の「プロジェクト」機能で、Node.js で動かすテスト、jsdom で動かす画面のテスト（`web` プロジェクト）、Workers で動かすテストを分ける。

カバレッジ 100% は、「すべての行と分岐を、少なくとも 1 回は通った」ことしか示さない。結果を確かめないテストでも 100% になる。そこで `domain` と `contract` には、ミューテーションテストを重ねる。

### 5.2 ドメインのテスト

#### 要件の計算例をそのままテストにする
要件 §6 の計算トレース（例1〜例4）は、そのまま 1 例 1 テストにする。テスト名は、要件の見出しと対応がつくよう日本語で書く。

```ts
describe("総スイープ額（要件 §6）", () => {
  it("例1：通常月（日次入力漏れあり・Suica 枠内）", () => {
    // 前提・精算入力・期待値は、要件 §6 の数値をそのまま書く
  });
});
```

architecture §5.1 の主要シナリオ 1〜7 も、同じように 1 シナリオ 1 テスト以上にする。

#### 性質ベースのテスト
`domain/money/`・`domain/calendar/`・`domain/settlement/` の公開関数には、性質ベースのテストを最低 1 つ書く。計算例は「その入力では正しい」ことしか示さないためである。fast-check でランダムな入力を作り、どんな入力でも成り立つべき性質を確かめる。

| 性質 | 防ぐ失敗 |
| :--- | :--- |
| 比率配分で、`追加返済額 ＋ 貯金額 ＝ 総スイープ額`、かつ `0 ≦ 追加返済額 ≦ 総スイープ額` | 端数処理で 1 円消える・増える［要件 §6 端数処理ルール］ |
| 固定額配分で、追加返済額が総スイープ額を超えない | 固定額のキャップ漏れ |
| 年払いの月割り `m = ceil(年額 ÷ 12)` について、`年額 ≦ m × 12 < 年額 ＋ 12` | 更新月の積立不足 |
| `PlainDate` の月の日数・曜日・加算が、`Date.UTC` で計算した結果と一致する | 自作の日付計算の誤り（テストでは `Date` を使ってよい） |
| どの日付で精算しても、精算目安日は前回精算日より後で、次の給料日を追い越さない（N は 0〜27） | 目安日の計算の誤り［schema §3.1.1］ |
| `Yen.of` が、安全な整数を必ず受け入れ、それ以外（小数・`NaN`・範囲外）を必ず拒む | Branded Type の生成の誤り（本書 §4.1 の `as` の例外の検証） |

#### ミューテーションテスト
Stryker は、`src/domain/`・`src/contract/` のコードをわざと壊し（例：`Math.floor` を `Math.ceil` に、Zod の `.max` を `.min` に入れ替える、`case` を消す）、どれか 1 つのテストが落ちるかを確かめる。落ちなかった変異（生き残り）は、テストが弱い箇所を示す。

手元で試した例を示す。配分の関数に、例のテストと性質のテストを書いた状態で、Stryker を動かした。

- 変異 17 個のうち 16 個は、テストが落ちて検出された。
- 1 個が生き残った。`case "savings_only":` の分岐を消すと、次の `case "fixed":` に落ちる。全額貯金のテストが固定額として `0` を渡していたため、固定額の計算でも同じ結果になり、テストが落ちなかった。
- このように、カバレッジが 100% でも残る見逃しを、変異スコアは数値で示す。

約束は次のとおりである。

- `src/domain/`・`src/contract/` の変異スコアは 100% とし、下回ったら CI を落とす（Stryker の `thresholds.break: 100`）。
- 生き残った変異は、テストを足して殺す。
- どう書き換えても結果が変わらない「等価な変異」だけは、`// Stryker disable next-line <変異の名前>: <等価である理由>` で除外してよい。除外はレビューで 1 件ずつ確かめる。
- Zod の判別共用体の選択肢を壊す変異（選択肢のオブジェクトを空にする、判別の値を空文字にするなど）では、Zod がスキーマを作る時点、つまりモジュールの読み込み時に例外を投げる。テストを実行する前に落ちるので、Stryker はこれを「実行時エラー」として集計し、スコアの分母に入れない。壊れたスキーマが使われることはないので、見逃しではない。上限の値のような定数を壊す変異は、実行時エラーにならず、通常どおりテストで検出する。

#### テストのデータ
数値はすべてダミー値にする。実際の給料や返済額は、テストにも書かない［architecture §4.2］。

### 5.3 API に対する結合テストのシナリオ

`test/scenarios/` には、利用者の操作の流れを API の呼び出しの列として書く。ローカルの D1 にマイグレーションを当ててから動かす。少なくとも次のシナリオを置く。

| シナリオ | 確かめること |
| :--- | :--- |
| 精算の途中でショートカットから支出が入る | 完了しようとすると「残高の写し直し」で拒まれ、写し直すと完了できる［要件 §5.3-3、schema §4.4］ |
| 精算の途中でカードを追加する | 完了しようとすると、ステップ 3 の写し直しで拒まれる［domain-design §7.3.4］ |
| 精算の中断と再開 | 再開時に、中断中の支出を含めて再集計される［要件 §5.3］ |
| 直近の精算の取り消し | 次のサイクルが空なら取り消せ、1 件でも支出があれば拒まれる［要件 §5.3-5］ |
| ショートカットの認証 | トークンがない・誤っていると 401、正しければ登録される［architecture §4.1］ |
| ショートカットの既定カテゴリ未設定 | カテゴリを省略した登録はエラーになる［schema §8 Q3］ |

これらは、ドメインの単体テストでは確かめられない。DB のトリガー、API の認証、ユースケースの照合がつながって初めて起きる流れだからである。

## 6. 機械で強制するしくみ

CI では、次の 6 つを実行する。どれか 1 つでも失敗したら、マージしない。

1. `biome ci --error-on-warnings .`（警告もエラーとして扱う）
2. `tsc --noEmit`
3. `vite build`（型チェックでは見つからない、CSS の読み込み失敗などを検出する）
4. `vitest run --coverage`（本書 §5.1 のカバレッジの下限を、設定ファイルで強制する）。API の定義の照合（`test/scenarios/api-docs.test.ts`）も、この中で動く
5. `stryker run`（`src/domain/`・`src/contract/` の変異スコア 100%）
6. `tbls lint` と `tbls diff`（DB の表定義の照合。`.github/scripts/build-schema-db.mjs` で `migrations/` を空の SQLite に当ててから動かす）

architecture §5.2 の各項目を、具体的なコマンドと下限で書いたものである。Stryker は、`domain`・`contract` に変更がない PR でも動かす。`contract` のスキーマはモジュールの読み込み時に作られるため、その部分の変異では関連テストを絞れず全テストが走る。そのため、手元（4 コア）と CI のどちらでも約 9 分かかる（2026-12-07 時点）。

### 6.1 規約と、それを強制するしくみ

「確認状況」は、2026-12-04〜05 に Biome 2.6.10・TS 7.0.2・Stryker 10.1.1 で、違反するコードと違反しないコードを実際に検査した結果である。`domain` と `usecase` の禁止（`throw` など）は、テストのファイル（`*.test.ts`）には適用しない。テストでは `.unwrap()` を使ってよいためである（本書 §3.3）。

| 規約 | しくみ | 確認状況 |
| :--- | :--- | :--- |
| 層の依存の向き（本書 §2.3） | Biome `noRestrictedImports` の `patterns` を、`overrides` で層ごとに設定 | 手元で確認済み（相対パス `../db/client` も、`!` による例外の指定も効く） |
| 層ごとの外部ライブラリの制限（ホワイトリスト） | 同上。`"**"` で全体を禁じ、許すパッケージと相対パスを `!` で外す | 手元で確認済み（`hono`・`@hono/zod-validator`・`vitest`・`node:crypto`・`cloudflare:workers` を検出し、`zod` と相対パスは通す。`"*"` ではスコープ付きの `@hono/zod-validator` を検出できない） |
| `domain`・`usecase` で `throw` しない | GritQL プラグイン（`overrides` で範囲を限定） | 手元で確認済み。範囲の外の `throw` は検出しない |
| `domain`・`usecase` で `.unwrap()` を使わない | 同上 | 手元で確認済み（引数なし・引数あり・静的メソッド `Result.unwrap(r, m)` のすべて） |
| `domain`・`usecase` で `let` を使わない | 同上 | 手元で確認済み（`for (let ...)` も検出。`const letter` のような名前には反応しない） |
| `domain`・`usecase` で破壊的な配列操作と `delete` を使わない | 同上 | 手元で確認済み（`push(a, b)`・引数なしの `sort()`・`delete`） |
| `switch` に `default` を書かない（`src/` 全体） | GritQL プラグイン（`src/` 全体に適用） | 手元で確認済み（`src/api/` でも検出。`export default` には反応しない） |
| `switch` の網羅 | Biome `useExhaustiveSwitchCases`（型情報を使う nursery ルール）。`requireExplicitCase: true` | 手元で確認済み（`default` があっても、書いていない `case` があれば検出） |
| `async` の戻り値の放置 | Biome `noFloatingPromises`（同上） | 手元で確認済み |
| `extends` で継承しない | GritQL プラグイン（全体に適用） | 手元で確認済み。`interface` の `extends` は検出しない |
| `Date.now()`・引数なしの `new Date()`・`Math.random()` を `runtime` の外で使わない | GritQL プラグイン | パターンは手元で確認済み（`new Date(0)` には反応しない）。範囲を「`runtime` 以外の全体」にした設定は未確認 |
| `domain`・`usecase` で `Date`・`crypto`・`globalThis` を使わない（`plain-date.ts` では `Date` だけを許す） | Biome `noRestrictedGlobals`。`plain-date.ts` は、`Date` を除いた `deniedGlobals` で上書きする | 手元で確認済み。`const now = Date.now` や `globalThis.Date.now()` も検出し、`plain-date.ts` の `crypto`・`globalThis` も検出 |
| `as` を使わない（`domain/money/`・`domain/calendar/`・`domain/ids.ts`・`domain/non-empty-text.ts` を除く） | Biome `noUnsafeTypeAssertion`（nursery。`as const` は許す） | 手元で確認済み |
| `any`・非 null アサーション（`!`）を使わない | Biome `noExplicitAny`・`noNonNullAssertion` | 既定［architecture §3.1］ |
| class のフィールドの `readonly` の付け忘れ | Biome `useReadonlyClassProperties`。`checkAllProperties: true`（既定では `private` と `#` のフィールドしか見ない） | 手元で確認済み（public のフィールドも検出）。`type` のプロパティには効かないので、レビューで見る |
| `default export` を使わない | Biome `noDefaultExport`（`src/worker.ts` を除く） | ルールの存在のみ確認 |
| `index.ts` で再エクスポートしない | Biome `noBarrelFile`・`noReExportAll` | ルールの存在のみ確認 |
| ファイル名のケバブケース | Biome `useFilenamingConvention` | ルールの存在のみ確認 |
| 円どうしを `+` で足さない、`readonly` 配列を変更しない | TS の型検査 | 手元で確認済み |
| パラメータープロパティ・`enum`・`namespace` を使わない | `tsconfig.json` の `erasableSyntaxOnly` | 手元で確認済み |
| テストが計算の誤りを見逃さない | Stryker の `thresholds.break: 100` | 手元で確認済み（生き残りがあると終了コード 1） |
| `web` の中の依存の向き（本書 §2.5） | Biome `noRestrictedImports` を、`src/web/state/`・`src/web/ui/` などのフォルダごとに `overrides` で設定 | 手元で確認済み（2026-12-07）。`ui` から `state`・`contract`・`api-client`・`hono/client` を、`state` から `ui`・`screens`・`domain`・`db` を検出する。フォルダごとの設定が、`src/web/**` 全体の設定を置き換えることも確かめた |
| `state` に JSX を書かない | GritQL プラグイン `web-state.grit`（`src/web/state/` のテスト以外に適用） | 手元で確認済み（2026-12-07。`<div>`・`<br />`・`<>` を検出）。PR #64 で設定に入れ、CI で毎回確かめている |
| `screens` に HTML の要素・`className`・`style` を書かない | GritQL プラグイン `web-screen.grit`（`src/web/screens/`・`main.tsx`・`app.tsx` のテスト以外に適用） | 手元で確認済み（2026-12-07。`<div>`・`<br />` と `className`・`style` を検出し、`<Card>`・`<Card.Body />`・`app.tsx` の `<QueryClientProvider>` は通す） |
| `web` に生の値と `style` 属性を書かない | GritQL プラグイン `web-design-values.grit`（`src/web/` のテスト以外に適用）。文字列・JSX の属性値・テンプレート文字列を正規表現で検査する | 手元で確認済み（2026-12-07。`bg-[#ff0000]`・テンプレート文字列の中の `text-[13px]`・`#fff`・`bg-red-500`・`text-white`・`fill-black/50`・`[mask-type:luminance]`・`rgba(...)`・`hsla(...)` を検出し、`bg-primary`・`whitespace-nowrap`・`data-open:bg-primary`・`#top`・日本語の文は通す） |
| `ui` で `fetch`・`window`・`localStorage` を使わない | Biome `noRestrictedGlobals`（`src/web/ui/` のテスト以外に適用）。フォルダの設定は全体の設定を置き換えるので、`deniedGlobals` には `Date` も並べて 4 つにする。`ui` のテストでは `fetch` を差し替えられるよう、`Date` だけを禁じる | 手元で確認済み（2026-12-07。`fetch`・`window`）。PR #64 で 4 つとも CI で毎回確かめている |
| `web` で `Date` を `format/date.ts` の外で使わない | Biome `noRestrictedGlobals`（`src/web/` のうち `format/date.ts` を除くすべてに適用。テストも含む） | 確認済み（PR #64）。`.github/scripts/check-lint-rules.mjs` で CI が毎回確かめる |
| Tailwind の既定の色を使えなくする | `theme.css` の `--color-*: initial;` | 手元で確認済み（2026-12-07、Tailwind 4.3.5。`bg-red-500`・`text-white` が CSS に出力されない） |
| CSS のファイルは `src/web/theme.css` だけ | `.github/scripts/check-lint-rules.mjs` の中で、`git ls-files --cached --others --exclude-standard -- src/web` から CSS を拾い、`theme.css` の 1 つだけであることと、`theme.css` が実在することを確かめる。まだコミットしていない CSS も見つける | 作成済み（PR #64）。一時ファイル `src/web/extra.css` を置くと CI が落ちることを確かめた |
| 抑制コメントを `domain`・`usecase` で使わない。Stryker の除外には理由を書く | CI のスクリプト（`.github/scripts/check-suppressions.sh`）で `git grep` し、等価な変異の除外以外があれば失敗させる。除外の行が `: <理由>` で終わっていなければ失敗させる | 作成済み（2026-12-05） |
| `as` を許すファイル（本書 §4.1）を、レビューなしに変えない | CI のスクリプト（`.github/scripts/check-assertion-exempt-files.mjs`）で、`biome.json` のうち `noUnsafeTypeAssertion` を `off` にした `overrides` の `includes` に当たるファイル（未コミットを含む）の SHA-256 を、`.github/scripts/assertion-exempt-files.sha256` と照合する。ファイルが増えた・変わった・消えたら失敗させる。改行は LF にそろえてから計算する。一覧は `--update` で書き直す | 作成済み（2026-12-14）。`yen.ts` の変更、入れ子のフォルダへのファイルの追加、ファイルの削除を検出し、テストのファイルは対象にしないことを確かめた |
| DB の表定義（`docs/generated/db/`）を `migrations/` と食い違わせない。表と列に説明を書く | `tbls diff` と `tbls lint`（`.tbls.yml` の `lint` で、`id`・`created_at`・`updated_at` を除く列と全テーブルに説明を求める）。文書だけの PR でも動かす | 作成済み（2026-12-17）。生成物の手での書き換えと、列の説明の削除で CI が落ちることを確かめた |
| API の定義（`docs/generated/api/`）を、ルートと `contract` のスキーマと食い違わせない。すべてのルートを定義に載せる | `test/scenarios/api-docs.test.ts` の `toMatchFileSnapshot` と、ルートの一覧との照合。`docs/generated/api/` を変えた PR は文書だけの PR とみなさない | 作成済み（2026-12-17）。文字数の上限の変更と、`documented` の付け忘れでテストが落ちることを確かめた |

nursery は、Biome の試験段階のルールである。Biome を更新すると、挙動や名前が変わる可能性があります。そのため Biome の版を固定し、更新するときは本書 §6.1 の確認をやり直す。

この確認は、`.github/scripts/check-lint-rules.mjs` で自動化し、CI で毎回動かす。上の表の規約ごとに、違反するコードと違反しないコードを一時フォルダの決まったパス（例：`src/domain/` の下）に置いて `biome lint` を当て、期待どおりの診断が出るかを確かめる。規約を足したり Biome を更新したりしたときは、このスクリプトの例も足す。

### 6.2 設定のイメージ

`biome.json` の `overrides` で、層ごとにルールを変える。`domain` と `usecase` の部分を示す。

```jsonc
{
  "plugins": ["./biome-plugins/no-inheritance.grit", "./biome-plugins/no-default-clause.grit"],
  "linter": {
    "domains": { "types": "all" },
    "rules": {
      "preset": "recommended",
      "nursery": {
        "useExhaustiveSwitchCases": { "level": "error", "options": { "requireExplicitCase": true } },
        "noFloatingPromises": "error",
        "noUnsafeTypeAssertion": "error"
      },
      "style": {
        "useReadonlyClassProperties": { "level": "error", "options": { "checkAllProperties": true } }
      }
    }
  },
  "overrides": [
    {
      "includes": ["src/domain/**", "src/usecase/**", "!**/*.test.ts"],
      "plugins": ["./biome-plugins/pure-core.grit"],
      "linter": {
        "rules": {
          "style": {
            "noRestrictedGlobals": {
              "level": "error",
              "options": { "deniedGlobals": { "Date": "PlainDate を使う", "crypto": "乱数・UUID は引数で受け取る", "globalThis": "グローバルに触らない" } }
            }
          }
        }
      }
    },
    {
      "includes": ["src/domain/**"],
      "linter": {
        "rules": {
          "style": {
            "noRestrictedImports": {
              "level": "error",
              "options": {
                "patterns": [
                  {
                    "group": ["**", "!better-result", "!./**", "!../**"],
                    "message": "domain が import してよい外部ライブラリは better-result だけ（coding-guide §2.3）"
                  },
                  {
                    "group": ["**/usecase/**", "**/contract/**", "**/db/**", "**/runtime/**", "**/api/**", "**/web/**", "**/worker"],
                    "message": "domain は他の層を import しない（coding-guide §2.3）"
                  }
                ]
              }
            }
          }
        }
      }
    },
    {
      "includes": ["src/domain/calendar/plain-date.ts"],
      "linter": {
        "rules": {
          "style": {
            "noRestrictedGlobals": {
              "level": "error",
              "options": { "deniedGlobals": { "crypto": "乱数・UUID は引数で受け取る", "globalThis": "グローバルに触らない" } }
            }
          }
        }
      }
    }
  ]
}
```

- 手元の Biome 2.6.10 では、`"recommended": true` に非推奨の警告が出た。代わりに `"preset": "recommended"` と書く。
- 外部ライブラリの禁止は、`"**"` で全体を禁じてから、許すものを `!` で外す。`"*"` は `/` を含む名前に一致しないので、`@hono/zod-validator` のようなスコープ付きのパッケージを素通りさせる。
- `domain` のテストのファイルは、テスト用の `overrides` で `vitest`・`fast-check` を許す（上では省略）。

`noRestrictedGlobals` のエラーには、設定に書いたメッセージではなく、Biome 既定の英語のメッセージ（`Do not use the global variable Date.`）が出た。

GritQL プラグインは、コードの形か構文の種類で、パターンを書く。

```grit
// biome-plugins/pure-core.grit（domain と usecase のテスト以外に適用）
language js

or {
  `throw $e` as $x where { register_diagnostic(span=$x, message="throw せず Result を返す（coding-guide §4.3）") },
  `$o.unwrap($...)` as $x where { register_diagnostic(span=$x, message="unwrap せず yield* か match を使う（coding-guide §4.3）") },
  `$o.push($...)` as $x where { register_diagnostic(span=$x, message="配列を書き換えない（coding-guide §4.2）") },
  `$o.sort($...)` as $x where { register_diagnostic(span=$x, message="toSorted を使う（coding-guide §4.2）") },
  `delete $p` as $x where { register_diagnostic(span=$x, message="delete しない（coding-guide §4.2）") },
  JsVariableDeclaration() as $x where {
    $x <: r"let[\s\S]*",
    register_diagnostic(span=$x, message="let を使わない（coding-guide §4.2）")
  },
  JsForVariableDeclaration() as $x where {
    $x <: r"let[\s\S]*",
    register_diagnostic(span=$x, message="let を使わない（coding-guide §4.2）")
  }
}
```

```grit
// biome-plugins/no-default-clause.grit（src/ 全体に適用）
language js

JsDefaultClause() as $x where { register_diagnostic(span=$x, message="default を書かず全 case を書く（coding-guide §4.4）") }
```

- 引数の数を問わず一致させるため、引数は `$...` で書く。`$o.sort($a)` と書くと、引数が 1 つの呼び出しにしか一致せず、`xs.sort()` や `xs.push(a, b)` を素通りさせる。`$o.unwrap($...)` は、静的メソッドの `Result.unwrap(r, "msg")` にも一致する。
- `for (let x of xs)` の `let` は、構文木では `JsVariableDeclaration` ではなく `JsForVariableDeclaration` になる。そのため両方を並べる。
- `pop`・`shift`・`unshift`・`splice`・`reverse`・`fill`・`copyWithin` も、`push` と同じ形で並べる。

`web` の GritQL プラグインは、次の形で書く（手元で確認済み、2026-12-07）。

```grit
// biome-plugins/web-screen.grit（src/web/screens/・src/web/main.tsx・src/web/app.tsx のテスト以外に適用）
language js

or {
  JsxAttribute(name=$n) as $x where {
    $n <: or { `className`, `style` },
    register_diagnostic(span=$x, message="screens に見た目を書かない。ui の部品に渡す（coding-guide §2.5）")
  },
  JsxOpeningElement(name=$n) as $x where {
    $n <: r"[a-z][\s\S]*",
    register_diagnostic(span=$x, message="screens に HTML の要素を書かない。ui の部品を使う（coding-guide §2.5）")
  },
  JsxSelfClosingElement(name=$n) as $x where {
    $n <: r"[a-z][\s\S]*",
    register_diagnostic(span=$x, message="screens に HTML の要素を書かない。ui の部品を使う（coding-guide §2.5）")
  }
}
```

```grit
// biome-plugins/web-design-values.grit（src/web/ のテスト以外に適用）。JsxString・JsTemplateChunkElement にも同じ正規表現を当てる
language js

or {
  JsxAttribute(name=$n) as $x where {
    $n <: `style`,
    register_diagnostic(span=$x, message="style を書かず、theme.css の値のクラスを使う（coding-guide §2.5）")
  },
  JsStringLiteralExpression() as $x where {
    $x <: r"[\s\S]*(?:#[0-9a-fA-F]{3,8}\b|-\[|\[[a-z-]+:|rgba?\(|hsla?\(|oklch\(|-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b|-(?:black|white)\b)[\s\S]*",
    register_diagnostic(span=$x, message="生の値を書かず、theme.css の値のクラスを使う（coding-guide §2.5）")
  }
}
```

- 正規表現の中のかっこは、`(?:...)` と書く。ただの `(...)` と書くと、Biome 2.6.10 は「regex pattern matched 1 variables, but expected 0」というエラーを出し、そのファイルの検査を止める。
- `state` の JSX の禁止（`biome-plugins/web-state.grit`）は、`JsxElement()`・`JsxSelfClosingElement()`・`JsxFragment()` の 3 つを `or` で並べる。
- `web` の 3 つのプラグインは、どれもテストのファイル（`*.test.ts`・`*.test.tsx`）に当てない（PR #64）。

### 6.3 機械では強制できないもの
次の規約は lint で検出できないので、レビュー（[.agents/verifier.md](../.agents/verifier.md)）で確かめる。

- 計算式が `domain` にあり、`usecase`・`api`・`web` で計算していないか。
- ドメインの class のメソッドが、新しいインスタンスを返しているか（`readonly` で書き換えは防げるが、設計の意図までは見ない）。
- 失敗した `Result` を、黙って捨てていないか（Rust の `#[must_use]` に相当する検査がない）。
- 要件の計算例と性質のテストが、変更した計算に対して揃っているか。
- Stryker の除外が、本当に等価な変異か。
- 名前が本書 §4.7 の対応表に沿っているか。
- `ui` や `screens` に業務の判定（例：`spendableRemaining < 0` なら警告の文を出す）を書いていないか。判定の結果は API の応答から受け取る（本書 §2.5）。
- 状態を置くフォルダが、本書 §2.5 の基準（API に送る内容や画面の切り替えに影響するか）に沿っているか。
- クラス名を文字列の連結（例：`"bg-" + color`）で組み立てていないか。連結すると、生の値の検査をすり抜け、Tailwind も CSS を出力しない。
- クラス名の綴りが正しいか（例：`bg-primry`）。Tailwind は知らないクラスを黙って無視するので、lint でも型検査でも検出できない。

## 7. 進め方

次の 5 段階で進める。各段階の終わりに PR を出し、レビューを経てマージする。

| 段階 | 作るもの | 完了の目安（どの観測で判断するか） |
| :--- | :--- | :--- |
| 1. ドメイン計算と単体テスト | `package.json`・`tsconfig.json`・`biome.json`・GritQL プラグイン・Stryker の設定・CI（PR #12 の `deploy.yml` の検査も、本書 §6 の 4 項目に合わせる）、`src/domain/` の `money`・`calendar`・`settlement`・`budget` | 要件 §6 の例1〜例4 と本書 §5.2 の性質のテストが通り、変異スコアが 100%。本書 §6.1 の禁止を破るコードを試しに書くと、CI が落ちる |
| 2. API の契約 | `src/contract/` の Zod スキーマと、その境界のテスト | 金額 0・小数・文字列・未知のキーを拒むテストが通る |
| 3. 細い縦串を 1 本、本番まで | 初回セットアップ［要件 §5.9］と「支出を 1 件記録して実質あと使える額が変わる」一連の流れを、`usecase`・`db`・`runtime`・`api`・最小限の画面まで通し、PR #12 の自動デプロイで本番へ公開する。Worker 側での Cloudflare Access JWT 検証［architecture §4.1］もこの段階で実装する | 本番のカスタムドメイン上で、Cloudflare Access 認証後に初回セットアップと支出登録ができ、画面表示に反映されること。有効な JWT を持たないリクエストは拒否されること。ここで初めて、ドメイン以外の層とデプロイ手順を実機で検証できる |
| 4. API の結合テストのシナリオ | `test/scenarios/` のシナリオ（本書 §5.3）と、それを通すユースケースと API | 本書 §5.3 のシナリオが、ローカルの D1 ですべて通る |
| 5. 画面 | ダッシュボード・精算ウィザード・マスタ管理の画面 | iPhone の Safari で、精算が 10 分以内に終わるか［要件 §7］。これは自動テストでは確かめられない |

なお、段階 1（PR #24）では `domain/statement/`（明細出力）と `resolveShortcutExpense`（ショートカット入力の補完）を未実装とし、利用側のユースケースを作る段階で追加することにした。どちらも段階 4 で追加済みである（`resolveShortcutExpense` は PR #47、`domain/statement/` は PR #58）。段階 2 の対象は上表のとおり API の契約とする。

段階 3 を早めに置くのは、ドメインの外で起きる問題（D1 の型、Workers の制約、デプロイ）を、作り込む前に見つけるためである。段階 1・2 だけを先に厚く作ると、縦串を通した時点で前提が崩れたときの手戻りが大きいと思います。

## 8. 分からないこと・まだ確かめていないこと

| 項目 | 状況 | 確かめる時期 |
| :--- | :--- | :--- |
| `@cloudflare/vitest-plugin` で、D1 のマイグレーションをテスト前に当てる設定 | 確認済み（2026-12-05、Issue #18）。`vitest.config.ts` で `readD1Migrations` を呼び、結果をバインディングで渡す。テストでは `beforeEach` で `applyD1Migrations`、`afterEach` で `reset()` を呼ぶ。`reset()` を呼ばないと、同じファイルの前のテストの行が残ることも確かめた。テストでだけ渡すバインディング（`TEST_MIGRATIONS`）の型は `test/integration/env.d.ts` に置き、`test/integration/tsconfig.json` で別に型検査する。ルートの設定はこのフォルダを除くので、`src` から参照すると型エラーになる（`.github/scripts/check-test-env-isolation.sh` が CI で確かめる）。トリガー・`CHECK` 制約・部分ユニークインデックスも、テストの中で効く（`test/integration/d1-harness.test.ts`） | ― |
| Workers 上のテストのカバレッジ | 確認済み（2026-12-05、Issue #18）。`src/db/` に置いた試しの関数を Workers 上のテストから呼び、Istanbul で行・分岐の数字と、通っていない行の番号が出ることを確かめた。試しの関数はリポジトリに入れていない。`db`・`usecase` のコードを足すときに、`vitest.config.ts` のカバレッジの対象に足す | ― |
| Drizzle 0.45 の drizzle-kit が出力するマイグレーションの形と、wrangler の `migrations_dir` の対応 | 確認済み（2026-12-05、Issue #18）。drizzle-kit 0.31.11 は `<out>/0000_<名前>.sql` の平らな形で出力し、`<out>/meta/` に JSON を置く。wrangler 4.171.0 の `d1 migrations apply --local` は、このフォルダをそのまま読んで適用できた（`meta/` は無視される）。トリガーは `drizzle-kit generate --custom` で空のファイルを作り、手で書く | ― |
| TS 7.0 と、各ツール（Vite・drizzle-kit）の組み合わせ | 型検査そのものと、Vitest・Stryker での実行は確認した。Vite と drizzle-kit との組み合わせは試していない | 段階 1・3 |
| Biome の型情報を使うルールの速さ | 確認済み（2026-12-10、PR #60）。段階 4 の終わりの時点で、`biome ci --error-on-warnings .` は手元で約 1.6 秒、CI で約 1.3 秒だった（192 ファイル。Biome 自身の計時は 860 ms）。開発中に都度実行できる速さであり、対処は要らないと判断した | ― |
| Temporal が Workers で使えるか | 調べていない。使えるなら、自作の `PlainDate` を置き換えられる可能性がある | 必要になったとき |
| Hono RPC で、ルートが増えたときの型検査の速さ | 確認済み（2026-12-10、PR #60）。段階 4 の終わりの時点で、ルートの `tsc --noEmit` は手元で約 2.4 秒、3 構成を通す `npm run typecheck` は手元で約 5.6 秒、CI で約 3.4 秒だった。開発中に都度実行できる速さであり、対処は要らないと判断した | ― |
| 綴りを間違えた Tailwind のクラスを、機械で検出する方法 | 調べていない。見つからなければ、レビューで見る（本書 §6.3） | 段階 5 |
| 本書 §2.5 の GritQL プラグインを、実際の画面のコードに当てたときの誤検出 | 小さな例でしか試していない。たとえば、`#add` のように 16 進数の文字だけでできた文字列は、色の値として検出してしまう。Tailwind の任意の値を使うバリアント（`data-[state=open]:`・`aria-[...]:`）も `-[` に一致して検出される。`data-open:`・`aria-expanded:` のような任意の値を使わない書き方は通る。PR #64 で設定に入れた時点では、段階 3 の最小限の画面に誤検出はなかった | 段階 5 |
