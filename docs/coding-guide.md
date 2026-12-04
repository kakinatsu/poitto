# ぽいっとすいーぷ（poitto） コード構成・コーディング規約

作成：2026-12-04（提案）

本書は、アプリのコードを書き始める前に、次の 4 点を決める。

- フォルダ構成と、層どうしの依存の向き
- 主要ライブラリの選定と理由
- コーディング規約（書き方の約束）と、それを機械で強制するしくみ
- 実装を進める順番

技術スタックと境界設計の大枠の正本は [アーキテクチャ・開発ガイドライン](architecture.md)、業務要件と計算式の正本は [要件定義書](requirements.md)、テーブル定義の正本は [DBスキーマ](schema.md) である。本書はそれらを具体的なコードの形に落とす文書であり、仕様は転記せず節番号で参照する。

## 0. この文書の読み方

### 0.1 事実と意見の区別
- 断定で書いた文は、調べた事実か、本書で決める約束である。
- 「〜と思います」「〜の可能性があります」と書いた文は、作成者の意見や推測である。
- 「手元で確認済み」と書いたものは、2026-12-04 に作成者が実際にツールを動かして確かめた結果である。

### 0.2 読む前提
読む人は TypeScript（以下 TS）が初めてで、Java の経験がある想定で書く。TS 特有の書き方には、短い説明を添える。

## 1. この構成で防ぎたい失敗

このアプリで最も避けたいのは、お金の計算が狂うことである。そこで、構成と規約は次の失敗を防ぐことを優先する。

| 防ぎたい失敗 | 防ぎ方 | 判断に使う観測 |
| :--- | :--- | :--- |
| 総スイープ額などの計算式が、要件の計算例と食い違う | 計算をすべて `src/domain/` に集め、要件 §6 の計算例をそのままテストにする | `vitest run` で例1〜例4 のテストが通るか |
| 計算が DB や現在時刻に引きずられ、テストで再現できない | ドメイン層から DB・HTTP・現在時刻・乱数に触れないことを、lint で強制する | `biome check .` がエラーを出すか |
| 円と比率、円と日数のような、意味の違う数を混ぜて計算する | 金額・比率・日付を、それぞれ専用の型にする | `tsc --noEmit` が型エラーを出すか |
| 小数の円が紛れ込む（例：`39583 × 0.3` をそのまま保存する） | 円の型は整数しか作れないようにし、比率は整数のベーシスポイントで持つ | 型エラーと、性質ベースのテスト |
| 失敗しうる処理の失敗を、呼び出し側が無視する | ドメインの失敗は例外ではなく `Result` 型で返す | `Result` から値を取り出すには `ok` の確認が要り、確認しないと型エラーになる |
| 画面と API で、入出力の形がずれる | 入出力の形を Zod のスキーマ 1 か所に書き、API と画面の両方がそれを使う | 形を変えると、使う側で型エラーになる |

一方、次の失敗はこの構成では防げない。

- 要件そのものの誤り。テストは要件の計算例に合わせるので、計算例が間違っていればテストも間違う。
- 本番でしか起きない不具合。Cloudflare Access、iPhone ショートカット、Web Push の受信は、自動テストでは確かめられない［AGENTS.md §3］。

## 2. フォルダ構成

### 2.1 全体

```text
.
├── docs/                      # 仕様と設計（正本）
├── migrations/                # D1 のマイグレーション（SQL）
├── test/
│   └── scenarios/             # API に対する結合テストのシナリオ（本書 §5.3）
└── src/
    ├── worker.ts              # Workers の入口。fetch（API と画面）と scheduled（Cron）を束ねる
    ├── domain/                # 【内部】計算とルール。純粋な TS だけで書く
    │   ├── result.ts          # Result 型と ok / err
    │   ├── money/             # 円（Yen）・比率（RatioBp）の型と演算
    │   ├── calendar/          # 暦日（PlainDate）・給料日・精算目安日・給料月
    │   ├── budget/            # ダッシュボードの計算（理論残高・実質あと使える額・ペース）［要件 §5.1］
    │   ├── recurring-cost/    # 定期支出の発生パターンと、精算の下書き行の初期状態［要件 §5.3-2］
    │   ├── settlement/        # 精算（総スイープ額・配分・振替リスト・取り消しの可否）［要件 §5.3・§6］
    │   └── statement/         # 明細の Markdown 出力［要件 §5.7］
    ├── contract/              # 【境界の約束】API の入出力の形（Zod スキーマ）。api と web が共有する
    ├── db/                    # 【出口】Drizzle のテーブル定義と、D1 を読み書きするリポジトリ
    │   ├── schema.ts
    │   └── repositories/
    ├── api/                   # 【入口】Hono のルーティング・認証・失敗から HTTP 応答への対応づけ
    │   ├── app.ts
    │   ├── app-type.ts        # 画面に渡す API の型だけを書くファイル（本書 §2.3）
    │   └── routes/
    └── web/                   # 画面（React）。最後に作る
```

[アーキテクチャ・開発ガイドライン](architecture.md) §2 の 4 層（`domain`・`db`・`api`・`web`）に対し、次の 3 つを足す。

- **`src/contract/`**：API の入出力の形を、Zod のスキーマとして置く場所。API と画面が同じスキーマを使うことで、入出力の形のずれを型エラーにする。`api` の中に置くと、画面が API のサーバー側のコードまで読み込みうるため、独立させる。
- **`src/worker.ts`**：Workers の入口。HTTP（`fetch`）とリマインダー通知の Cron（`scheduled`）の 2 つを受けるため、API の中ではなく最上位に置く。PR #12 の `wrangler.toml.example` では入口を `src/api/index.ts` と仮置きしているので、初期構築のときにこちらへ合わせる。
- **`test/scenarios/`**：API を外から叩く結合テスト。1 つのファイルの単体テストではなく、複数の API 呼び出しをまたぐシナリオなので、ソースの横ではなく専用のフォルダに置く。

Web Push の送信（VAPID の署名と暗号化）は、通知の実装に着手するときに置き場所を決める。DB と同じく外部へ出ていく処理なので、`src/notify/` のような出口の層になると思います。

### 2.2 各層の責務

| 層 | 書くもの | 書かないもの |
| :--- | :--- | :--- |
| `domain` | 計算式、業務ルールの判定（例：精算を取り消せるか）、金額・日付の型 | SQL、HTTP、現在時刻の取得、乱数、Zod |
| `contract` | API の入出力の Zod スキーマ（数値は素の `number` のまま） | 業務ルール、ドメインの型への変換 |
| `db` | テーブル定義、行の読み書き、行からドメインの型への変換 | 計算（合計の集計 SQL は可。総スイープ額などの業務計算は不可） |
| `api` | 入力の検証、ドメインの型への変換、ドメイン関数とリポジトリの呼び出し、失敗から HTTP 応答への対応づけ | 計算式 |
| `web` | 表示と入力 | 計算式（表示する数値は API から受け取る） |

画面で計算をしないのは、同じ計算が API と画面の 2 か所に書かれ、片方だけ直す事故を防ぐためである。たとえば「実質あと使える額」も、画面では計算せず API の応答をそのまま表示する。

`contract` が数値を素の `number` のまま扱い、ドメインの型（`Yen` など）に変換しないのには理由がある。`contract` は画面にも読み込まれるため、ドメインのコードに依存させると、画面がドメインの計算を呼べる状態になる。ドメインの型への変換は、`api` の入口で 1 回だけ行う。

### 2.3 依存の向き

矢印は「import してよい」を表す。逆向きの import は禁止する。

```mermaid
flowchart LR
  worker[worker.ts] --> api
  api --> domain
  api --> db
  api --> contract
  db --> domain
  web --> contract
  web -. "型だけ（app-type.ts）" .-> api
```

| import する側 ＼ される側 | `domain` | `contract` | `db` | `api` | `web` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `domain` | ― | ✕ | ✕ | ✕ | ✕ |
| `contract` | ✕ | ― | ✕ | ✕ | ✕ |
| `db` | ○ | ✕ | ― | ✕ | ✕ |
| `api` | ○ | ○ | ○ | ― | ✕ |
| `web` | ✕ | ○ | ✕ | `app-type.ts` だけ | ― |

外部ライブラリの import も層ごとに絞る。

- `domain`：外部ライブラリを import しない。テストのファイルだけは、`vitest` と `fast-check` を使ってよい。
- `contract`：`zod` だけ。
- `db`：`drizzle-orm` と `zod`（行の検証）。
- `api`：`hono`、`@hono/zod-validator`、`zod`。
- `web`：`react` などの画面用ライブラリと、Hono RPC のクライアント（`hono/client`）。

画面が API の型を使うのは、Hono RPC で API の応答の型を画面に伝えるためである［architecture §2］。このとき画面に読み込むのは、型だけを書いた `src/api/app-type.ts` に限る。`import type` は JavaScript に変換すると消えるので、サーバーのコードが画面に混ざることはない。

これらの禁止は、Biome の lint で機械的に検出する。本書 §6 に、`domain` と `web` の設定例を示す。`contract`・`db` も同じ書き方で設定できる。

### 2.4 ファイルの分け方
- ファイル名は小文字のケバブケース（例：`total-sweep.ts`）にする。
- 1 ファイルには、1 つの概念（型とその操作）を置く。たとえば総スイープ額の計算と配分は、`settlement/total-sweep.ts` と `settlement/allocation.ts` に分ける。
- テストは、対象と同じフォルダに `*.test.ts` として置く（例：`settlement/total-sweep.test.ts`）。
- フォルダの中身をまとめて再エクスポートするだけの `index.ts`（バレルファイル）は作らない。どこで定義されたかを追いにくくなり、循環 import の原因にもなるためである。
- 層の中では相対パスで import する（例：`../money/yen`）。パスの別名（`@/domain` のような書き方）は、設定が増えるので当面使わない。

## 3. ライブラリの選定

版は 2026-12-04 時点の npm の `latest` である。初期構築では、この時点の版を固定して入れる。

### 3.1 採用するもの

| 用途 | 採用 | 版 | 理由 |
| :--- | :--- | :--- | :--- |
| 言語 | TypeScript | 7.0.2 | 2026-07 に出た 7.0 系。型検査が Go で書き直され、速い。後述の小さなコードで `tsc` が通ることを手元で確認済み |
| Web フレームワーク | Hono | 4.13.23 | 既定どおり［architecture §1］。Workers で動き、RPC で応答の型を画面へ渡せる |
| 入力の検証 | Zod ＋ `@hono/zod-validator` | 4.6.7 ／ 0.9.1 | 既定どおり。スキーマから TS の型を作れるので、「型＝検証＝ドキュメント」が 1 か所で済む |
| D1 へのアクセス | Drizzle ORM ＋ drizzle-kit | 0.45.4 ／ 0.31.11 | 既定どおり。1.0 は RC のため、安定版を使う（本書 §3.3） |
| テスト | Vitest | 5.1.2 | 既定どおり |
| Workers 上のテスト | `@cloudflare/vitest-plugin` | 1.10.3 | 旧 `@cloudflare/vitest-pool-workers`（2026-08 に改名）。本物の Workers ランタイムとローカルの D1 でテストできる。Vitest 4.1 以上・5 に対応 |
| 性質ベースのテスト | fast-check | 4.11.0 | 「どんな入力でも、追加返済＋貯金＝総スイープ額」のような性質を、ランダムな入力で確かめる（本書 §5.2） |
| lint とフォーマット | Biome | 2.6.10 | 既定どおり。層ごとの import 禁止と、独自ルール（GritQL プラグイン）を書ける（本書 §6） |
| Result 型 | 使わない（自作） | ― | 20 行ほどの型と関数で足りる（本書 §3.3） |
| 日付 | 使わない（自作の `PlainDate`） | ― | JST 固定で夏時間がないので、暦日の計算だけで足りる（本書 §4.4） |
| 画面 | React ＋ Vite ＋ Tailwind CSS | 19.3.1 ／ 8.4.1 ／ ― | 既定どおり。ルーターやデータ取得のライブラリは、画面に着手するとき（本書 §7 の段階 5）に決める |

### 3.2 採用しないもの
- **OpenAPI の生成（`@hono/zod-openapi` など）**：利用者も開発者も 1 人で、API の利用者は自分の画面と iPhone ショートカットだけである。ショートカット用の API は 1 本なので、`docs/` に入出力を書けば足りると思います。
- **依存関係の検査ツール（dependency-cruiser など）**：層の import 禁止は Biome だけで書けることを手元で確認したため、ツールを増やさない。
- **日付ライブラリ（date-fns・Day.js など）と Temporal**：JST は UTC+9 で夏時間がない。そのため、時刻から JST の日付を出すには 9 時間を足すだけでよい。Temporal が Workers で使えるかは確かめていない（本書 §8）。

### 3.3 迷った点と推奨

#### Result 型：自作を推奨する
候補は次の 3 つである。

| 案 | 書き味 | 事実 |
| :--- | :--- | :--- |
| **A. 自作（推奨）** | `if (!r.ok) return r;` で早期 return する。Rust の `?` を手で書く形 | 依存なし。中身は判別共用体（後述）だけ |
| B. neverthrow | `r.map(...).andThen(...)` のメソッドチェーン | 最新の 8.2.0 は 2025-02-21 公開で、以後 1 年 9 か月リリースがない |
| C. better-result | メソッドチェーンに加え、`Result.gen` で `?` に近い書き方ができる | 3.0.1 が 2026-08 公開。ジェネレーター（`function*` と `yield*`）を使う |

A を推奨する理由は次の 2 つである。

- ドメインの計算の多くは失敗しない。失敗しうるのは、値の生成（例：整数でない円）と業務ルールの判定（例：取り消せない）くらいで、チェーンが長くなる場面は少ないと思います。
- `if (!r.ok) return r;` は、TS の「型の絞り込み」（`if` の後で型が狭まるしくみ）そのものなので、TS の基本を覚える教材にもなる。B・C は、ライブラリ固有の書き方を別に覚える必要がある。

チェーンを書きたくなる場面が増えたら、C への移行を検討すればよいと思います。A の `Result` は `{ ok, value }` か `{ ok, error }` の形なので、移行は機械的に置き換えられる可能性が高いです。

#### Drizzle：安定版 0.45 を推奨する
- 事実：1.0 は 2026-11-20 の RC 6 が最新で、その RC 6 でもマイグレーションに破壊的な変更が入っている。
- TS が初めての段階で、RC の破壊的変更を追うのは負担が大きいと思います。
- DB へのアクセスは `src/db/` に閉じるので、1.0 への移行が必要になっても、影響はこのフォルダとマイグレーションに限られる。

#### TypeScript：7.0 を推奨する
- 事実：7.0.2 が npm の `latest` であり、2026-07-08 に公開された。
- 手元で、本書 §4 の書き方（Branded Type、readonly 配列、Hono と Zod）を含むコードを、`strict` などの設定で型検査できることを確認した。
- ただし、TS の内部 API に依存するツールが 7.0 に対応していない可能性があります。初期構築で困ったら 6.0 系に戻します。

#### ユースケース層は、まだ作らない
「精算を完了する」のような、DB の読み込み → 計算 → 書き込みの流れを、`api` のハンドラーに書くか、`src/usecase/` のような層を足して書くかの選択がある。

最初は `api` のハンドラーに書くことを推奨する。層が少ないほうが、TS に慣れるまでの見通しがよいと思います。次のどちらかが起きたら、ユースケース層を足すことを提案する。

- 1 つのハンドラーが 30 行を超える。
- 同じ流れを、2 つ以上のハンドラーが使う（例：画面からの登録とショートカットからの登録）。

## 4. コーディング規約

### 4.1 金額・比率・日付は専用の型にする

素の `number` で円を表すと、円どうしの計算で小数が紛れても、比率と円を足しても、型検査は何も言わない。そこで、次の型を `src/domain/money/` と `src/domain/calendar/` に定義する。

| 型 | 意味 | 作れる値 |
| :--- | :--- | :--- |
| `Yen` | 符号付きの円 | 安全な整数（`Number.isSafeInteger`）。総スイープ額・未記録分・来月補充額など |
| `NonNegativeYen` | 0 以上の円 | 給料・実残高・変動費枠など［要件 §6 金額の制約］ |
| `PositiveYen` | 1 以上の円 | 日次支出・途中補充・年額など［要件 §6 金額の制約］ |
| `RatioBp` | 比率（ベーシスポイント） | 0〜10000 の整数。10000 が 100%［schema §1.3］ |
| `PlainDate` | JST の暦日 | 実在する日付だけ（2 月 30 日は作れない） |

これらは Branded Type（中身は `number` だが、型検査上は別物として扱う型）で作る［architecture §3.2］。円を class にしない理由は、`===` で比べられることと、JSON や DB との受け渡しで変換が要らないことである。

```ts
// src/domain/money/yen.ts（イメージ）
declare const yenBrand: unique symbol;
export type Yen = number & { readonly [yenBrand]: true };

declare const nonNegativeBrand: unique symbol;
export type NonNegativeYen = Yen & { readonly [nonNegativeBrand]: true };

// 型と同じ名前のオブジェクトに、生成と演算の関数をまとめる（TS でよく使う書き方）
export const Yen = {
  of(n: number): Result<Yen, "NotSafeInteger"> { /* 整数か確かめてから作る */ },
  nonNegative(n: number): Result<NonNegativeYen, "NotSafeInteger" | "Negative"> { /* ... */ },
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

`a + b` を禁止するのは、足し算の結果が本当に整数かを、`Yen.add` の 1 か所で保証するためである。

Branded Type の値を作る関数の中では、`number` を `Yen` とみなす型アサーション（`as`）が要る。`as` は原則禁止なので［architecture §3.1］、例外は `src/domain/money/` と `src/domain/calendar/` に限る。`as` の前の検査が正しいかは型検査では分からないので、性質ベースのテストで確かめる（本書 §5.2）。

### 4.2 ドメインのデータは不変にし、変更は新しい値を返す

Rust の struct ＋ メソッドに近い書き方をする。

- データの形は `type` で書き、すべてのプロパティに `readonly` を付ける。配列は `readonly T[]` にする。
- 振る舞いを持たせたいもの（サイクル・精算の下書きなど）は、次の約束を守る class にしてよい。
  - コンストラクターは `private` にし、生成は `static` の関数で行う。検証が要るなら `Result` を返す。
  - フィールドはすべて `readonly` にする。
  - 「変更」するメソッドは、自分を書き換えず、新しいインスタンスを返す。
  - `extends`（継承）を使わない。共通の性質は `type` や `interface` で表す。
- 配列を変更するメソッド（`push`・`sort`・`splice` など）を使わない。代わりに、新しい配列を返す `toSorted`・`concat`・スプレッド構文（`[...xs, x]`）を使う。`readonly T[]` にしておけば、`push` は型エラーになる。

```ts
// src/domain/settlement/settlement-draft.ts（イメージ）
export class SettlementDraft {
  private constructor(
    readonly cycleId: CycleId,
    readonly salary: NonNegativeYen | null,
    readonly debitActualBalance: NonNegativeYen | null,
  ) {}

  static start(cycleId: CycleId): SettlementDraft {
    return new SettlementDraft(cycleId, null, null);
  }

  withSalary(salary: NonNegativeYen): SettlementDraft {
    return new SettlementDraft(this.cycleId, salary, this.debitActualBalance);
  }

  // withDebitActualBalance なども、同じく新しいインスタンスを返す

  complete(input: CompletionInput): Result<SettlementResult, CompletionError> {
    // 未入力の項目があれば err を返す。throw しない
  }
}

// 呼び出し側はメソッドチェーンで書ける
const result = SettlementDraft.start(cycleId)
  .withSalary(salary)
  .withDebitActualBalance(balance)
  .complete(input);
```

ドメインの class のインスタンスは、そのまま API の応答にしない。応答の形は `contract` のスキーマに合わせて、`api` で詰め替える。class のまま JSON にすると、メソッドが消えて別の形になるためである。

### 4.3 失敗は例外ではなく Result で返す

ドメイン層では `throw` を使わない［architecture §3.1］。失敗しうる関数は `Result` を返す。

```ts
// src/domain/result.ts
export type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });
```

```ts
// 使う側：Rust の ? を手で書く形
const salary = Yen.nonNegative(input.salary);
if (!salary.ok) return salary;   // 失敗ならそのまま返す
salary.value;                     // ここから先は、成功の値として型が絞られている
```

失敗の種類は、`type` フィールドを持つオブジェクトの判別共用体で書く。

```ts
export type CompletionError =
  | { readonly type: "SalaryMissing" }
  | { readonly type: "DebitBalanceStale" }      // 実残高の入力後にデビット支出が変わった［schema §4.4］
  | { readonly type: "ExternalTotalChanged"; readonly latest: NonNegativeYen };
```

`switch (e.type)` で失敗の種類ごとに処理を分け、`default` 節で `never` の網羅性検査を行う［architecture §3.2］。失敗の種類を足したとき、対応を書き忘れた箇所が型エラーになる。

ドメイン層の外では、次のように使い分ける。

- **想定内の失敗**（入力の不備、業務ルール違反）：`Result` で受け取り、`api` で HTTP 応答（400・409 など）に対応づける。
- **想定外の失敗**（D1 に接続できない、など）：例外のままにし、Hono の `onError` で 500 にまとめて返す。

### 4.4 時刻と乱数は引数で受け取る

ドメイン層は、現在時刻・乱数・UUID を自分で作らない。必要なら、呼び出し側が引数で渡す。

```ts
// ✕ ドメインの中で現在時刻を読む（テストのたびに結果が変わる）
function daysUntilTarget(): number { const today = new Date(); /* ... */ }

// ○ 今日の日付を引数で受け取る（テストで任意の日付を渡せる）
function daysUntilTarget(today: PlainDate, target: PlainDate): number { /* ... */ }
```

現在時刻を読むのは `api`（と `worker.ts` の Cron）だけである。読んだ時刻は、すぐに JST の `PlainDate` に変換してドメインに渡す。

日付の計算は、自作の `PlainDate`（`src/domain/calendar/plain-date.ts`）で行う。必要な操作は、月の日数、日付の加算、曜日、2 つの日付の差の 4 つくらいである。

- JST（`Asia/Tokyo`）は UTC+9 で夏時間がない。そのため、UTC の時刻に 9 時間を足せば JST の日付になる。
- 中身の計算には、JavaScript の `Date.UTC` と `getUTC*` を使ってよい。これらは現在時刻を読まない、ただの計算だからである。
- `Date` を使ってよいのは、このファイルとそのテストだけとする（本書 §6 で強制する）。

### 4.5 入口で検証し、ドメインの型に変換する

`api` の処理は、次の順に流す。

1. `contract` のスキーマで入力を検証する（`@hono/zod-validator`）。検証に通らなければ 400 を返す。
2. 検証済みの値を、ドメインの型（`PositiveYen` など）に変換する。
3. リポジトリで DB から読み、ドメインの関数で計算する。
4. 結果を DB に書き、`contract` の形に詰め替えて返す。

DB から読んだ行も、信用せずに検証してからドメインの型に変換する［schema §9］。

### 4.6 名前

コードの識別子は英語にする。要件の用語とコードの名前の対応は、次の表に従う。列名は [DBスキーマ](schema.md) に合わせ、`snake_case` を `camelCase` に変える。

| 要件の用語 | コードの名前 |
| :--- | :--- |
| 精算サイクル | `Cycle` |
| 精算 ／ 精算の下書き | `Settlement` ／ `SettlementDraft` |
| 支出 ／ 途中補充 | `Expense` ／ `DebitTopUp` |
| 支払方法（デビット・外部払い） | `PaymentKind`（`"debit"`・`"external"`） |
| 定期支出 ／ 臨時固定費 | `RecurringCost` ／ `AdhocCost` |
| 発生パターン（毎月定額・年払い積立・毎月変動・不定期） | `RecurringCostKind`（`"fixed"`・`"annual_reserve"`・`"variable"`・`"occasional"`） |
| 変動費枠 | `variableBudget` |
| デビット開始残高 ／ 理論残高 ／ 精算時実残高 | `debitOpeningBalance` ／ `debitTheoreticalBalance` ／ `debitActualBalance` |
| デビット支払い実績 ／ 未記録分 | `debitSpent` ／ `unrecordedAmount` |
| 外部払い実績 | `externalActual` |
| メイン口座の余り ／ 変動費の余り | `mainSurplus` ／ `variableSurplus` |
| 総スイープ額 | `totalSweep` |
| デビット口座への来月補充額 | `debitRefill` |
| 追加返済 ／ 貯金 | `extraRepayment` ／ `savings` |
| 実質あと使える額 | `spendableRemaining` |
| 精算目安日 ／ 給料月 | `settlementTargetDate` ／ `payMonth` |

- 型と class は `PascalCase`、関数と変数は `camelCase` にする。
- 列挙値の文字列は、DB の値（`snake_case`）をそのまま使う（例：`"annual_reserve"`）。DB とコードで書き方を変えると、変換の処理と、その誤りが生まれるためである。
- 表にない用語を足すときは、この表に追記する。

### 4.7 その他
- **`default export` を使わない**：名前付きの export だけにする。名前を変えて import できてしまうと、検索しにくくなるためである。Workers の入口（`src/worker.ts`）だけは、Workers の決まりで `default export` が要るので例外とする。
- **コメントには「なぜ」を書く**：コードを読めば分かる「何をしているか」は書かない。計算式には、要件の節番号を添える（例：`// 要件 §6 変動費の余り`）。
- **`util.ts`・`helper.ts`・`common.ts` を作らない**［AGENTS.md §2］。置き場所に迷ったら相談する。

## 5. テストの書き方

### 5.1 層ごとの棲み分け

| 層 | テストの種類 | 実行環境 | 確かめること |
| :--- | :--- | :--- | :--- |
| `domain` | 単体テスト（例＋性質） | Node.js | 計算式と業務ルール |
| `contract` | 単体テスト | Node.js | 受け付ける入力・拒む入力の境界（例：金額 0 は拒む） |
| `db` | 結合テスト | Workers ＋ ローカルの D1 | 行とドメインの型の変換、`CHECK` 制約、トリガー［schema §8 Q1］ |
| `api`（`test/scenarios/`） | 結合テスト（シナリオ） | Workers ＋ ローカルの D1 | 複数の API 呼び出しをまたぐ流れ（本書 §5.3） |

業務計算のテストは `domain` にだけ書く［AGENTS.md §2］。`api` や `db` のテストで計算結果の正しさを細かく確かめると、同じことを 2 か所でテストすることになる。

Vitest の「プロジェクト」機能で、Node.js で動かすテストと、Workers で動かすテストを分ける。`domain` のテストは Workers を起動しないので速い。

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
計算例は「その入力では正しい」ことしか示さない。そこで、どんな入力でも成り立つべき性質を、fast-check でランダムな入力を数百通り作って確かめる。たとえば次の性質である。

| 性質 | 防ぐ失敗 |
| :--- | :--- |
| 比率配分で、`追加返済額 ＋ 貯金額 ＝ 総スイープ額`、かつ `0 ≦ 追加返済額 ≦ 総スイープ額` | 端数処理で 1 円消える・増える［要件 §6 端数処理ルール］ |
| 固定額配分で、追加返済額が総スイープ額を超えない | 固定額のキャップ漏れ |
| 年払いの月割り `m = ceil(年額 ÷ 12)` について、`年額 ≦ m × 12 < 年額 ＋ 12` | 更新月の積立不足 |
| `PlainDate` の月の日数・曜日・加算が、`Date.UTC` で計算した結果と一致する | 自作の日付計算の誤り（テストでは `Date` を使ってよい） |
| どの日付で精算しても、精算目安日は前回精算日より後で、次の給料日を追い越さない（N は 0〜27） | 目安日の計算の誤り［schema §3.1.1］ |

#### テストのデータ
数値はすべてダミー値にする。実際の給料や返済額は、テストにも書かない［architecture §4.2］。

### 5.3 API に対する結合テストのシナリオ

`test/scenarios/` には、利用者の操作の流れを API の呼び出しの列として書く。ローカルの D1 にマイグレーションを当ててから動かす。

```text
シナリオ例：精算の途中でショートカットから支出が入る
  1. 支出を 3 件登録する（デビット 2 件、外部払い 1 件）
  2. 精算を始め、ステップ 3 でデビットの実残高を入力する
  3. ショートカットの API から、デビットの支出を 1 件登録する
  4. 精算を完了しようとすると、「実残高の入れ直し」で拒まれる［要件 §5.3-3、schema §4.4］
  5. 実残高を入れ直すと、完了できる
```

このシナリオは、ドメインの単体テストでは確かめられない。変更回数のトリガー（DB）、ショートカットの認証（API）、完了時の照合（API とドメイン）がつながって初めて起きる流れだからである。

## 6. 機械で強制するしくみ

規約のうち、機械で検出できるものは CI で落とす。CI のコマンドは architecture §5.2 のとおり、`biome check .`・`tsc --noEmit`・`vitest run` の 3 つである。

### 6.1 規約と、それを強制するしくみ

「確認状況」は、2026-12-04 に Biome 2.6.10 と TS 7.0.2 で、違反するコードと違反しないコードを実際に検査した結果である。

| 規約 | しくみ | 確認状況 |
| :--- | :--- | :--- |
| `domain` から `db`・`api`・`web` を import しない | Biome `noRestrictedImports` の `patterns`（`src/domain/**` に限定） | 手元で確認済み（相対パス `../db/client` も検出） |
| `domain` から `drizzle-orm`・`hono` を import しない | 同上の `paths` と `patterns` | 手元で確認済み（`drizzle-orm/d1` も検出） |
| `web` は `api/app-type.ts` 以外の `api` を import しない | 同上。`!**/api/app-type` で例外を指定 | 手元で確認済み |
| `domain` で `throw` しない | Biome の GritQL プラグイン（`src/domain/**` に限定） | 手元で確認済み。`domain` の外の `throw` は、意図どおり検出しない |
| `domain` で `Date.now()`・`new Date()`・`Math.random()` を使わない | 同上 | 手元で確認済み |
| `domain` で `Date`・`crypto`・`globalThis` を使わない（`plain-date.ts` とそのテストを除く） | Biome `noRestrictedGlobals` | 手元で確認済み。`const now = Date.now` や `globalThis.Date.now()` も検出 |
| `extends` で継承しない | GritQL プラグイン | 手元で確認済み。`interface` の `extends` は検出しない |
| `as` を使わない（`money/`・`calendar/` を除く） | Biome `noUnsafeTypeAssertion`（`as const` は許す） | 手元で確認済み。ただし nursery（試験段階）のルールなので、Biome の更新で挙動が変わりうる |
| `any`・非 null アサーション（`!`）を使わない | Biome `noExplicitAny`・`noNonNullAssertion` | 既定［architecture §3.1］ |
| `readonly` の付け忘れ | Biome `useReadonlyClassProperties` | ルールの存在のみ確認 |
| `default export` を使わない | Biome `noDefaultExport`（`src/worker.ts` を除く） | ルールの存在のみ確認 |
| `index.ts` で再エクスポートしない | Biome `noBarrelFile`・`noReExportAll` | ルールの存在のみ確認 |
| 円どうしを `+` で足さない、`readonly` 配列を変更しない | TS の型検査 | 手元で確認済み |
| 配列の範囲外アクセス、省略可能なプロパティの扱い | `tsconfig.json` の `noUncheckedIndexedAccess`・`exactOptionalPropertyTypes` | 既定［architecture §3.2］ |

### 6.2 設定のイメージ

`biome.json` の `overrides` で、フォルダごとにルールを変える。

```jsonc
{
  "overrides": [
    {
      "includes": ["src/domain/**"],
      "plugins": ["./biome-plugins/domain-purity.grit"],
      "linter": {
        "rules": {
          "style": {
            "noRestrictedImports": {
              "level": "error",
              "options": {
                "paths": {
                  "drizzle-orm": "domain から DB に触らない（coding-guide §2.3）",
                  "hono": "domain から HTTP に触らない（coding-guide §2.3）"
                },
                "patterns": [
                  {
                    "group": ["**/db/**", "**/api/**", "**/web/**", "**/contract/**", "drizzle-orm/**", "hono/**", "zod"],
                    "message": "domain は他の層と外部ライブラリを import しない（coding-guide §2.3）"
                  }
                ]
              }
            },
            "noRestrictedGlobals": {
              "level": "error",
              "options": { "deniedGlobals": { "Date": "PlainDate を使う", "crypto": "乱数・UUID は引数で受け取る", "globalThis": "グローバルに触らない" } }
            }
          }
        }
      }
    },
    {
      "includes": ["src/domain/calendar/plain-date.ts", "src/domain/calendar/plain-date.test.ts"],
      "linter": { "rules": { "style": { "noRestrictedGlobals": "off" } } }
    }
  ]
}
```

`noRestrictedGlobals` のエラーには、設定に書いたメッセージではなく、Biome 既定の英語のメッセージ（`Do not use the global variable Date.`）が出た。そのため、なぜ禁止かは本書を見て確かめることになる。

GritQL プラグインは、コードの形でパターンを書く。

```grit
// biome-plugins/domain-purity.grit
language js

or {
  `Date.now()` as $x where { register_diagnostic(span=$x, message="domain では現在時刻を引数で受け取る") },
  `new Date()` as $x where { register_diagnostic(span=$x, message="domain では現在時刻を引数で受け取る") },
  `Math.random()` as $x where { register_diagnostic(span=$x, message="domain で乱数を使わない") },
  `throw $e` as $x where { register_diagnostic(span=$x, message="domain では throw せず Result を返す") },
  `class $name extends $base { $body }` as $x where { register_diagnostic(span=$x, message="継承を使わない") }
}
```

`extends` の禁止は、`domain` だけでなく全体にかけるのがよいと思います。ただし React などのライブラリの使い方で `extends` が要る場面が出たら、そのときに範囲を見直す。

### 6.3 機械では強制できないもの
次の規約は lint で検出できないので、レビュー（[.agents/verifier.md](../.agents/verifier.md)）で確かめる。

- 計算式が `domain` にあり、`api` や `web` で計算していないか。
- ドメインの class のメソッドが、新しいインスタンスを返しているか（`readonly` で書き換えは防げるが、設計の意図までは見ない）。
- 要件の計算例と性質のテストが、変更した計算に対して揃っているか。
- 名前が本書 §4.6 の対応表に沿っているか。

## 7. 進め方

次の 5 段階で進める。各段階の終わりに PR を出し、レビューを経てマージする。

| 段階 | 作るもの | 完了の目安（どの観測で判断するか） |
| :--- | :--- | :--- |
| 1. ドメイン計算と単体テスト | `package.json`・`tsconfig.json`・`biome.json`・CI、`src/domain/` の `money`・`calendar`・`settlement`・`budget` | 要件 §6 の例1〜例4 と本書 §5.2 の性質のテストが通る。本書 §6.1 の禁止を破るコードを試しに書くと、CI が落ちる |
| 2. API の契約 | `src/contract/` の Zod スキーマと、その境界のテスト | スキーマから作った型で、画面と API の入出力が表せる。金額 0・小数・文字列などを拒むテストが通る |
| 3. 細い縦串を 1 本、本番まで | 「支出を 1 件記録し、実質あと使える額が変わる」を、DB・API・最小限の画面まで通し、PR #12 の自動デプロイで本番に出す | 本番の URL で、Cloudflare Access を通った後に支出を登録でき、表示が変わる。ここで初めて、ドメイン以外の層と、デプロイの手順を実機で確かめられる |
| 4. API の結合テストのシナリオ | `test/scenarios/` のシナリオ（本書 §5.3）と、それを通す API | 精算の中断・再開、取り消し、ショートカットからの割り込みのシナリオが、ローカルの D1 で通る |
| 5. 画面 | ダッシュボード・精算ウィザード・マスタ管理の画面 | iPhone の Safari で、精算が 10 分以内に終わるか［要件 §7］。これは自動テストでは確かめられない |

段階 3 を早めに置くのは、ドメインの外で起きる問題（D1 の型、Workers の制約、デプロイ）を、作り込む前に見つけるためである。段階 1・2 だけを先に厚く作ると、縦串を通した時点で前提が崩れたときの手戻りが大きいと思います。

## 8. 分からないこと・まだ確かめていないこと

| 項目 | 状況 | 確かめる時期 |
| :--- | :--- | :--- |
| `@cloudflare/vitest-plugin` で、D1 のマイグレーションをテスト前に当てる設定 | 公式の移行ガイドに `readD1Migrations` がある。実際の設定は試していない | 段階 3 |
| Drizzle 0.45 の drizzle-kit が出力するマイグレーションの形と、wrangler の `migrations_dir` の対応 | 試していない。PR #12 の `docs/deployment.md` §6 でも未確定 | 段階 3 |
| TS 7.0 と、各ツール（Vitest・Vite・drizzle-kit）の組み合わせ | 型検査そのものは通ることを確認した。ツールとの組み合わせは試していない | 段階 1 |
| Temporal が Workers で使えるか | 調べていない。使えるなら、自作の `PlainDate` を置き換えられる可能性がある | 必要になったとき |
| Hono RPC で、ルートが増えたときの型検査の速さ | 試していない | 段階 4 |
| Biome の nursery ルール（`noUnsafeTypeAssertion`）が、更新で変わらないか | 試験段階のルールである | Biome を更新するたび |
| 金額の上限 | 要件 §6 は下限だけを定め、上限がない。`Yen.add` の結果が安全な整数（約 9,007 兆）を超えないことを保証するには、入口で上限（例：1 件 1 億円）を設けるのが簡単だと思います。仕様の追加になるので、要件の変更として相談したい | 段階 2 |
