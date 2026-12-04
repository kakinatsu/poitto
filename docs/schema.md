# ぽいっとすいーぷ（poitto） DBスキーマ・ドメインモデル定義（草案）

作成：2026-12-04（草案。未決事項は本書 §7 を参照）

本ドキュメントは、Cloudflare D1（SQLite）上のテーブル定義と、それぞれが要件のどこに対応するかを定める。業務要件と計算式の正本は [要件定義書](requirements.md)、技術構成と型規約の正本は [アーキテクチャ・開発ガイドライン](architecture.md) であり、ここでは転記せず節番号で参照する。

## 0. この草案の読み方

各設計判断には、根拠の種類を次の記号で付ける。

- **［要件 §x］**：要件定義書に書かれている事実に基づく判断。
- **［architecture §x］**：アーキテクチャ・開発ガイドラインに書かれている事実に基づく判断。
- **［仮定 Ax］**：文書からは決まらないため、草案作成者が置いた仮定。本書 §6 に一覧がある。
- **［未決 Qx］**：仮定を置くと影響が大きいため、利用者の判断を待つ事項。本書 §7 に一覧がある。

節番号は、「要件 §x」なら要件定義書の節、「本書 §x」ならこの文書の節を指す。

## 1. 設計方針

### 1.1 マスタは「現在の設定」、精算は「その時点の写し」を持つ
予算マスタ（固定費・枠・借入条件）は、画面から何度でも書き換えられる現在の設定として持つ。一方、精算（要件 §5.3）は、確定時点の金額をすべて自分の行に写し取って保存する。

こうする理由は、履歴（要件 §5.6）がマスタ変更の影響を受けないようにするためである。たとえば家賃を 60,000円から 62,000円に変えても、過去の精算履歴の固定費は 60,000円のまま残る。

代わりに、マスタを適用開始日つきで履歴管理する方式（effective dating）は採らない。個人利用で、過去時点のマスタを参照する機能が要件にないためである［仮定 A1］。

### 1.2 金額・率はすべて整数で持つ
- 金額は `INTEGER`（円）で持つ［要件 §6 端数処理ルール］。
- 年利は `INTEGER` のベーシスポイント（1 = 0.01%）で持つ。15.0% は `1500` になる。月の利息は `floor(残高 × 年利bp ÷ 120000)` で、浮動小数点を使わずに計算できる［要件 §6、仮定 A2］。
- 比率（スイープ配分）も同じくベーシスポイント（10000 = 100%）で持つ。

### 1.3 日付と時刻
- 支出日などの「日付」は `TEXT` の `YYYY-MM-DD` で持ち、日本時間（Asia/Tokyo）の暦日とする［仮定 A3］。
- 作成・更新時刻は `TEXT` の ISO 8601（UTC）で持つ。

### 1.4 列挙値は TEXT ＋ CHECK 制約で持つ
SQLite には列挙型がないため、`TEXT` 列に `CHECK (col IN (...))` を付ける。Drizzle の `text({ enum: [...] })` は TypeScript の型を絞るだけで DB 制約を作らないため、`check()` を併記する。読み出し時は Zod で検証してからドメイン型へ変換する［architecture §2・§3］。

### 1.5 削除の扱い
- 支出・途中補充は物理削除できる。ただし、精算が完了した期間の行は変更・削除できないものとする（API 層で拒否する）［仮定 A4］。
- マスタ（カテゴリ・外部払い枠・固定費・借入）は、過去の行から参照されるため物理削除しない。`archived_at` を入れて画面から隠す。

## 2. 全体像

```mermaid
erDiagram
  loans |o--o| settings : "スイープ返済先"
  periods ||--o{ expenses : "含む"
  periods ||--o{ debit_top_ups : "含む"
  periods ||--o| settlements : "締める"
  categories ||--o{ expenses : "分類"
  external_envelopes |o--o{ categories : "既定の支払先"
  external_envelopes |o--o{ expenses : "外部払いの枠"
  settlements ||--o{ settlement_cost_lines : "固定費"
  settlements ||--o{ settlement_envelope_lines : "外部払い実績"
  settlements ||--o{ settlement_transfers : "振替"
  fixed_costs |o--o{ settlement_cost_lines : "写し元"
  loans |o--o{ settlement_cost_lines : "写し元"
  loans ||--o{ loan_balance_records : "残高"
  settlements |o--o{ loan_balance_records : "ステップ6"
  loans |o--o{ settlement_transfers : "返済先"
  external_envelopes ||--o{ settlement_envelope_lines : "写し元"
```

テーブルは役割で 3 群に分かれる。

| 群 | テーブル | 役割 |
| :--- | :--- | :--- |
| マスタ | `settings` / `categories` / `external_envelopes` / `fixed_costs` / `loans` | 予算マスタ（要件 §5.4）。現在の設定 |
| 日次の記録 | `periods` / `expenses` / `debit_top_ups` | ダッシュボード（要件 §5.1）と記録（要件 §5.2） |
| 精算と履歴 | `settlements` / `settlement_*` / `loan_balance_records` | 精算ウィザード（要件 §5.3）・履歴（要件 §5.6） |

API トークンと Webhook URL は Workers Secrets で管理し、DB には持たない［architecture §4.2］。リマインダー（要件 §5.8）は Cron Triggers で実現し、テーブルを必要としない。

## 3. マスタ

### 3.1 `settings`（単一行の全体設定）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK, `CHECK (id = 1)` | 単一行を保証する |
| `payday_day` | INTEGER | `CHECK (payday_day BETWEEN 1 AND 31)` | 給料日（例：25）。リマインダーと残り日数の計算に使う［要件 §2・§5.1］ |
| `default_salary` | INTEGER | `>= 0` | 精算ステップ1の初期値［要件 §5.3-1］ |
| `variable_budget` | INTEGER | `>= 0` | 変動費の月枠（例：50,000）［要件 §5.4］ |
| `daily_cap` | INTEGER | NULL 可, `>= 0` | 1日キャップ（例：1,000）。NULL はペース判定なし［要件 §5.1・§5.4］ |
| `sweep_rule` | TEXT | `IN ('fixed','ratio')` | スイープ配分ルールの種類［要件 §5.4］ |
| `sweep_repay_fixed` | INTEGER | NULL 可, `>= 0` | `fixed` のときの返済額 |
| `sweep_repay_ratio_bp` | INTEGER | NULL 可, `BETWEEN 0 AND 10000` | `ratio` のときの返済比率 |
| `sweep_target_loan_id` | INTEGER | NULL 可, FK → `loans.id` | 返済の振替先。NULL なら全額を貯金へ［仮定 A5］ |
| `updated_at` | TEXT | NOT NULL | |

表全体に `CHECK` を付け、`sweep_rule = 'fixed'` なら `sweep_repay_fixed` が非 NULL、`'ratio'` なら `sweep_repay_ratio_bp` が非 NULL であることを強制する。こうすると「比率モードなのに比率が未設定」という状態を DB が受け付けない。

### 3.2 `categories`（支出カテゴリ）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `name` | TEXT | NOT NULL, UNIQUE | 例：食費・日用品・昼ごはん・交通費 |
| `monthly_allocation` | INTEGER | NULL 可, `>= 0` | カテゴリ内訳（例：食費 30,000）［要件 §5.4］ |
| `counts_toward_daily_cap` | INTEGER | `IN (0,1)` | 1日キャップの対象か（例：食費・日用品は 1）［要件 §5.4］ |
| `default_envelope_id` | INTEGER | NULL 可, FK → `external_envelopes.id` | 既定の支払先。NULL はデビット［要件 §5.2］ |
| `sort_order` | INTEGER | NOT NULL | 入力画面での並び順 |
| `archived_at` | TEXT | NULL 可 | |

内訳の合計が `settings.variable_budget` と一致することは DB で強制しない。内訳は目安なので、合計の不一致は画面で警告すれば足りると考える［仮定 A6］。

### 3.3 `external_envelopes`（外部払い枠＝仮想封筒）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `name` | TEXT | NOT NULL, UNIQUE | 例：Suica昼ごはん・交通費 |
| `monthly_limit` | INTEGER | `>= 0` | 月の枠（例：10,000）［要件 §5.4］ |
| `sort_order` | INTEGER | NOT NULL | |
| `archived_at` | TEXT | NULL 可 | |

外部払い枠は、支払手段（Suica）ではなく「何のための枠か」（昼ごはん・交通費）の単位で持つ。要件の例も「Suica昼ごはん 10,000円、交通費など」と、用途ごとに枠を立てている［要件 §5.4］。

外部払い枠は変動費の月枠の内側にあるものとして扱う［要件 §6 変動費の余りの注記］。

### 3.4 `fixed_costs`（固定費・年払いサブスク）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `name` | TEXT | NOT NULL | 例：家賃・電気代・サービスA |
| `billing_cycle` | TEXT | `IN ('monthly','variable','annual')` | 請求サイクル［要件 §5.4、仮定 A7］ |
| `amount` | INTEGER | `>= 0` | `monthly`/`variable` は月額、`annual` は年額 |
| `renewal_month` | INTEGER | NULL 可, `BETWEEN 1 AND 12` | `annual` のときの更新月。`annual` なら必須 |
| `is_split` | INTEGER | `IN (0,1)` | 折半の有無［要件 §5.4、未決 Q2］ |
| `sort_order` | INTEGER | NOT NULL | |
| `archived_at` | TEXT | NULL 可 | |

`billing_cycle` の意味は次のとおりとする［仮定 A7］。

- `monthly`：毎月同額。精算ウィザードでは確認のみ。
- `variable`：月によって有無や金額が変わる（例：2か月ごとの水道代、光熱費）。精算ウィザードで毎月入力を促す［要件 §5.3-2］。
- `annual`：年払いサブスク。月割り積立額 `ceil(amount ÷ 12)` を毎月の固定費として計上する［要件 §6 端数処理ルール］。積立額は計算で求まるため列として持たない。

借入返済・奨学金の月額はここに登録しない。`loans.monthly_payment` から精算時に固定費の行を作る（本書 §5.2）。同じ金額を 2 か所に書くと、片方だけ更新して食い違う失敗が起きるためである。

### 3.5 `loans`（借り入れ・奨学金）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `name` | TEXT | NOT NULL | |
| `kind` | TEXT | `IN ('loan','scholarship')` | ［要件 §5.4］ |
| `annual_rate_bp` | INTEGER | `>= 0` | 年利（bp）。奨学金の無利子は 0［要件 §5.4］ |
| `monthly_payment` | INTEGER | `> 0` | 月の約定返済額（例：20,000） |
| `archived_at` | TEXT | NULL 可 | 完済後に隠す |

現在の残高はこの表に持たず、`loan_balance_records` の最新行から求める（本書 §5.5）。残高を 2 か所に持たないことで、推移（要件 §5.6）と現在値の食い違いを防ぐ。

## 4. 日次の記録

### 4.1 `periods`（精算期間）

ある精算の完了から次の精算の完了までを 1 期間とする。通常は給料日から次の給料日までにあたる。支出と途中補充は、どれか 1 つの期間に属する。

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `start_on` | TEXT | NOT NULL | 期間の開始日（前の精算の完了日） |
| `debit_opening_balance` | INTEGER | NOT NULL | デビット開始残高（例：50,000）［要件 §6 平時ダッシュボード］ |
| `variable_budget` | INTEGER | `>= 0` | この期間の変動費の月枠（開始時の写し）［要件 §6］ |
| `closed_at` | TEXT | NULL 可 | 精算完了時刻。NULL の期間が「今の期間」 |

- 開いている期間（`closed_at IS NULL`）は常に 1 件だけとする。部分ユニークインデックスで制約する予定だが、Drizzle での書き方は実装時に確認する。
- 精算が完了すると、その期間を閉じ、次の期間を作る。次の期間の `debit_opening_balance` は、精算時の「来月の変動費枠」と同じ値になる。補充によってデビット残高をちょうど枠に合わせるためである［要件 §6 デビット口座への来月補充額］。
- 導入初月だけは、利用者が入力した実残高で最初の期間を作る。
- `variable_budget` を期間に写すのは、期間の途中でマスタの月枠を変えても今月の枠が動かないようにするためである。今月のデビット残高は、すでに旧い枠に合わせて補充されている。

期間を日付の範囲で決めず、行として持つ理由は本書 §7 の Q1 に書いた。

### 4.2 `expenses`（支出）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `period_id` | INTEGER | FK → `periods.id`, NOT NULL | 所属する期間［未決 Q1］ |
| `occurred_on` | TEXT | NOT NULL | 支出日。明細出力（要件 §5.7）の日付 |
| `amount` | INTEGER | `> 0` | 金額［未決 Q7］ |
| `category_id` | INTEGER | FK → `categories.id`, NOT NULL | ［要件 §5.2］ |
| `payment_kind` | TEXT | `IN ('debit','external')` | 支払方法［要件 §5.2］ |
| `envelope_id` | INTEGER | NULL 可, FK → `external_envelopes.id` | 外部払いの枠 |
| `memo` | TEXT | NULL 可 | 用途メモ［要件 §5.2・§5.7］ |
| `source` | TEXT | `IN ('web','shortcut')` | 登録経路［要件 §5.2］ |
| `client_request_id` | TEXT | NULL 可, UNIQUE | ショートカットの二重送信対策［仮定 A8］ |
| `created_at` / `updated_at` | TEXT | NOT NULL | |

- 表全体の `CHECK`：`(payment_kind = 'debit' AND envelope_id IS NULL) OR (payment_kind = 'external' AND envelope_id IS NOT NULL)`。「外部払いなのに枠がない」行を DB が拒否する。
- `envelope_id` が NULL かどうかだけで支払方法を表すこともできる。だが NULL に意味を持たせると読み手が誤解しやすく、ドメイン層の判別共用体とも対応しにくいため、`payment_kind` を明示する。
- インデックス：`(period_id, payment_kind)`（ダッシュボードの集計）、`(occurred_on)`（明細出力の期間指定）。

### 4.3 `debit_top_ups`（途中補充）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `period_id` | INTEGER | FK → `periods.id`, NOT NULL | |
| `occurred_on` | TEXT | NOT NULL | |
| `amount` | INTEGER | `> 0` | メイン → デビットの移動額［要件 §5.2］ |
| `memo` | TEXT | NULL 可 | |
| `created_at` | TEXT | NOT NULL | |

要件上、資金移動は `メイン → デビット` の 1 種類しかないため、汎用の「振替」テーブルにはしない［要件 §5.2］。

## 5. 精算と履歴

### 5.1 `settlements`（月次精算）

1 期間につき 1 件。ウィザードの途中保存（中断・再開）と、完了後の履歴を兼ねる［要件 §5.3］。

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `period_id` | INTEGER | FK, UNIQUE, NOT NULL | 締める期間 |
| `status` | TEXT | `IN ('draft','completed')` | |
| `current_step` | INTEGER | `BETWEEN 1 AND 7` | 再開位置［要件 §5.3］ |
| `salary` | INTEGER | NULL 可, `>= 0` | ステップ1 |
| `extra_income` | INTEGER | `>= 0`, 既定 0 | 臨時収入［要件 §5.3-1］ |
| `extra_income_memo` | TEXT | NULL 可 | |
| `debit_actual_balance` | INTEGER | NULL 可 | ステップ3 の月末実残高 |
| `next_variable_budget` | INTEGER | NULL 可, `>= 0` | 来月の変動費枠（確定時の写し） |
| `debit_spent` | INTEGER | NULL 可 | 計算結果：デビット支払い実績 |
| `unrecorded_amount` | INTEGER | NULL 可 | 計算結果：未記録分（負もありうる）［未決 Q6］ |
| `main_surplus` | INTEGER | NULL 可 | 計算結果：メイン口座の余り |
| `variable_surplus` | INTEGER | NULL 可 | 計算結果：変動費の余り |
| `total_sweep` | INTEGER | NULL 可 | 計算結果：総スイープ額（負は赤字） |
| `started_at` / `completed_at` | TEXT | `completed_at` は NULL 可 | |

- `status = 'completed'` のときは、入力列と計算結果列がすべて非 NULL であることを `CHECK` で強制する。下書き中は未入力を許す。
- 計算結果を保存するのは、履歴（要件 §5.6）を「当時の計算」のまま残すためである。入力から毎回再計算する方式だと、将来計算式を直したときに過去の履歴まで変わる。代わりに、入力と結果が食い違う余地が生まれる。これは、結果を書くのを精算完了の 1 回だけにし、完了後は更新しないことで抑える。

### 5.2 `settlement_cost_lines`（精算時の固定費の行）

ステップ2 で確認・修正した固定費を写す。

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `settlement_id` | INTEGER | FK, NOT NULL | |
| `source` | TEXT | `IN ('fixed_cost','loan','adhoc')` | 行の出どころ |
| `fixed_cost_id` | INTEGER | NULL 可, FK | `source = 'fixed_cost'` のとき必須 |
| `loan_id` | INTEGER | NULL 可, FK | `source = 'loan'` のとき必須 |
| `name` | TEXT | NOT NULL | 名称の写し |
| `amount` | INTEGER | `>= 0` | 今月の実績額（自己負担分）［未決 Q2］ |
| `sort_order` | INTEGER | NOT NULL | |

- 表全体の `CHECK` で、`source` と `fixed_cost_id`・`loan_id` の組み合わせを強制する（`adhoc` なら両方 NULL）。
- `adhoc` は臨時の固定費で、導入初月の「前月分の未払クレカ請求」がこれに当たる［要件 §5.3-2］。
- `annual` の固定費は、月割り積立額を `amount` に入れる。
- `variable` で今月請求がない項目は、`amount = 0` の行として残す。「確認して 0 円だった」ことと「確認し忘れた」ことを区別するためである［仮定 A9］。

### 5.3 `settlement_envelope_lines`（精算時の外部払い実績）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `settlement_id` | INTEGER | FK, PK の一部 | |
| `envelope_id` | INTEGER | FK, PK の一部 | |
| `monthly_limit` | INTEGER | `>= 0` | 枠の写し |
| `recorded_total` | INTEGER | `>= 0` | 日次入力の合計（初期値の写し） |
| `actual_amount` | INTEGER | `>= 0` | 修正後の実績［要件 §5.3-4］ |

`recorded_total` と `actual_amount` を両方持つのは、日次入力がどれだけ漏れていたかを後から振り返れるようにするためである［仮定 A10］。

### 5.4 `settlement_transfers`（振替チェックリスト）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `settlement_id` | INTEGER | FK, NOT NULL | |
| `kind` | TEXT | `IN ('debit_refill','loan_repayment','savings','savings_withdrawal')` | 振替の種類［要件 §5.3-5］ |
| `loan_id` | INTEGER | NULL 可, FK | `loan_repayment` のとき必須 |
| `amount` | INTEGER | `>= 0` | ［未決 Q3］ |
| `checked_at` | TEXT | NULL 可 | 銀行アプリで実行済みにした時刻 |
| `sort_order` | INTEGER | NOT NULL | |

- `savings_withdrawal` は赤字時の「貯金口座 → メイン口座（補填）」である［要件 §5.3-5］。
- 赤字時の返済・貯金は、要件どおり `amount = 0` の行として出す。

### 5.5 `loan_balance_records`（借入残高の記録）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `loan_id` | INTEGER | FK, NOT NULL | |
| `recorded_on` | TEXT | NOT NULL | |
| `balance` | INTEGER | `>= 0` | 残高［要件 §5.3-6・§5.6］ |
| `settlement_id` | INTEGER | NULL 可, FK | 精算ステップ6 で入力したとき。初期登録や手動修正では NULL |
| `created_at` | TEXT | NOT NULL | |

- 現在の残高は `loan_id` ごとに `recorded_on`（同日なら `id`）が最大の行とする。
- 完済シミュレーション（要件 §5.5）の結果は保存せず、毎回計算する。入力がすべて DB にあり、計算は純粋関数で再現できるためである。

## 6. 仮定の一覧

| ID | 仮定 | 崩れたときの影響 |
| :--- | :--- | :--- |
| A1 | マスタの過去時点の値を参照する機能は不要。精算の写しで履歴は足りる | マスタに適用開始日を持たせる改修が要る |
| A2 | 年利は小数第2位（0.01%）までで足りる | bp より細かい単位に変える |
| A3 | 日付は日本時間の暦日で扱う | 日付境界の計算を見直す |
| A4 | 精算完了後の期間の支出は編集させない | 編集を許すなら、精算結果の再計算方針が要る |
| A5 | スイープの返済先は借入 1 件 | 複数の借入へ配分するなら配分ルール表が要る |
| A6 | カテゴリ内訳の合計と月枠の一致は強制しない | 強制するなら保存時の検証を追加する |
| A7 | 請求サイクルは `monthly` / `variable` / `annual` の 3 種で足りる | 種類を追加する（`never` 網羅性チェックで漏れを検出できる） |
| A8 | ショートカットは二重送信しうるので、任意の `client_request_id` で重複を弾く | 不要なら列を削る |
| A9 | 請求なしの月も 0 円の行として残す | 行を作らない方式にしても計算結果は同じ |
| A10 | 外部払いの記録漏れ額を振り返りたい | 不要なら `recorded_total` を削る |

## 7. 未決事項（利用者の判断を待つもの）

各項目に、草案で採った仮の答え（仮説）を添える。

- **Q1 支出がどの期間に属するかを何で決めるか**
  - 仮説：登録時点で開いている期間に `period_id` で紐づける。
  - 理由：25日の精算より前に使った分は、日付が 25日でも前の期間に入るのが自然だと考える。日付の範囲で決めると、給料日当日がどちらの期間か曖昧になる。
  - 代償：精算の下書き中に登録した支出は前の期間に入るため、ステップ4 の初期値が途中で変わりうる。
- **Q2 折半の固定費は、どの額を登録するか**
  - 仮説：マスタの `amount` には請求の総額を入れ、自己負担額は `amount ÷ 2` で求める。端数の扱い（切り上げ／切り捨て）は未定。
  - 別案：マスタには最初から自己負担額を入れ、`is_split` は表示用の印にとどめる。
- **Q3 来月補充額がマイナスになったときの扱い**
  - 起こる例：月枠 50,000円で、途中補充をしたが使わず、月末実残高が 52,000円になった場合。補充額は `50,000 − 52,000 = −2,000円` になる。
  - 要件に記述がない。仮説は「デビット → メインへ 2,000円戻す」振替を出すことである。この場合は `kind` に `debit_return` を追加する。
- **Q4 配分ルールの端数と上限**
  - 比率指定で 1円未満が出たとき、返済と貯金のどちらに寄せるか（仮説：返済を切り捨て、残りを貯金）。
  - 固定額指定で総スイープ額が固定額を下回るとき（仮説：返済は総スイープ額までに抑え、貯金は 0円）。
- **Q5 チェックリストの「借入返済」は約定返済か、繰上返済か**
  - 仮説：約定返済（例：月 20,000円）は固定費として差し引き済みなので、チェックリストの返済はスイープからの繰上返済である。
- **Q6 未記録分を明細出力（要件 §5.7）に含めるか**
  - 仮説：「未記録分」という行として含める。含めないと、明細の合計が実際の支出より少なくなるためである。
- **Q7 返金・取消をどう記録するか**
  - 草案は `amount > 0` とし、取消は行の削除で表す。返金をマイナスの支出として記録したい場合は制約を変える。
- **Q8 期間の途中で外部払い枠の金額を変えたとき、ダッシュボードに即時反映するか**
  - 仮説：即時反映する（マスタを直接読む）。精算時に `settlement_envelope_lines` へ写すので、履歴には影響しない。
- **Q9 年払いの積立額を「残高」として追跡するか**
  - 仮説：初期版では追跡しない。要件は「メイン口座にそのままプールして相殺する」としているため［要件 §4 設計原則］。

## 8. ドメイン層との対応（実装時の指針）

- `src/db/` のリポジトリは、DB の行を Zod で検証したうえで、Branded Types を持つドメイン型へ変換して返す。年利と配分比率はどちらも bp だが意味が違うので、`AnnualRateBp` と `RatioBp` のように別の型にする［architecture §3.2］。
- 計算結果（本書 §5.1 の結果列・§5.4 の振替）は `src/domain/` の純粋関数が作る。DB 層は計算をしない。
- `status`・`kind`・`billing_cycle` などの列挙値は、ドメイン層で判別共用体にし、`never` で網羅性を検査する。
