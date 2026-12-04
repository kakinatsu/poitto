# ぽいっとすいーぷ（poitto） DBスキーマ・ドメインモデル定義（草案）

作成：2026-12-04（草案。未決事項は本書 §7 を参照）

次の要件変更を反映済みである。要件の節番号は、これらの変更後の要件定義書を指す。

- 借り入れの残高・金利を管理しない（PR #4）
- 定期支出を 4 パターンに分け、最低返済額を定期支出マスタへ統合する（PR #6）
- ルームシェアの共同費を、支払者・本人分担率の属性と計算ルールとして扱う（PR #7、レビュー中）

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
予算マスタ（定期支出・変動費枠・外部払い枠・スイープ配分ルール・分担の属性）は、画面から何度でも書き換えられる現在の設定として持つ。一方、精算（要件 §5.3）は、確定時点の金額・支払者・分担率をすべて自分の行に写し取って保存する。

こうする理由は、履歴（要件 §5.6）がマスタ変更の影響を受けないようにするためである。たとえば家賃を 60,000円から 62,000円に変えても、過去の精算履歴の定期支出は 60,000円のまま残る。分担率を変えた場合も、過去の負担ビューは変わらない［要件 §4 設計原則］。

代わりに、マスタを適用開始日つきで履歴管理する方式（effective dating）は採らない。個人利用で、過去時点のマスタを参照する機能が要件にないためである［仮定 A1］。

### 1.2 金額・率はすべて整数で持つ
- 金額は `INTEGER`（円）で持つ［要件 §6 端数処理ルール］。
- 本人分担率とスイープの配分比率は `INTEGER` のベーシスポイント（1 = 0.01%、10000 = 100%）で持つ。折半は `5000` になる。本人負担額は `floor(全額 × 分担率bp ÷ 10000)` で、浮動小数点を使わずに計算できる［要件 §6］。

### 1.3 金額は常に全額で持ち、負担額は計算する
支出・定期支出の金額列は、分担があっても常に全額を入れる［要件 §4 設計原則］。本人負担額と他者分は、全額と分担率から計算する。

ただし、精算の写し（本書 §5）だけは本人負担額も列として保存する。端数処理の規則を将来変えても、過去の精算結果が変わらないようにするためである。

### 1.4 他者は人物として持たない
支払者は「本人」か「他者」かだけを持ち、人物のテーブルは作らない［要件 §4 用語］。誰が誰に払ったかは外部の立替管理システムの責務である。相手の名前などの個人情報を DB に持たない利点もある。

### 1.5 日付と時刻
- 支出日などの「日付」は `TEXT` の `YYYY-MM-DD` で持ち、日本時間（Asia/Tokyo）の暦日とする［仮定 A3］。
- 作成・更新時刻は `TEXT` の ISO 8601（UTC）で持つ。

### 1.6 列挙値は TEXT ＋ CHECK 制約で持つ
SQLite には列挙型がないため、`TEXT` 列に `CHECK (col IN (...))` を付ける。Drizzle の `text({ enum: [...] })` は TypeScript の型を絞るだけで DB 制約を作らないため、`check()` を併記する。読み出し時は Zod で検証してからドメイン型へ変換する［architecture §2・§3］。

### 1.7 削除の扱い
- 支出・途中補充・立替精算の記録は物理削除できる。ただし、精算が完了した期間の行は変更・削除できないものとする（API 層で拒否する）［仮定 A4］。
- マスタ（カテゴリ・外部払い枠・定期支出）は、過去の行から参照されるため物理削除しない。`archived_at` を入れて画面から隠す［要件 §5.4］。

## 2. 全体像

```mermaid
erDiagram
  periods ||--o{ expenses : "含む"
  periods ||--o{ debit_top_ups : "含む"
  periods ||--o| settlements : "締める"
  periods ||--o{ reimbursement_payments : "差額を計上"
  categories ||--o{ expenses : "分類"
  external_envelopes |o--o{ categories : "既定の支払先"
  external_envelopes |o--o{ expenses : "外部払いの枠"
  settlements ||--o{ settlement_cost_lines : "定期支出・臨時"
  settlements ||--o{ settlement_envelope_lines : "外部払い実績"
  settlements ||--o{ settlement_transfers : "振替"
  recurring_costs |o--o{ settlement_cost_lines : "写し元"
  external_envelopes ||--o{ settlement_envelope_lines : "写し元"
```

テーブルは役割で 3 群（計 12 テーブル）に分かれる。

| 群 | テーブル | 役割 |
| :--- | :--- | :--- |
| マスタ | `settings` / `categories` / `external_envelopes` / `recurring_costs` | 予算マスタ（要件 §5.4）。現在の設定 |
| 日次の記録 | `periods` / `expenses` / `debit_top_ups` / `reimbursement_payments` | ダッシュボード（要件 §5.1）・記録（要件 §5.2）・立替精算の記録（要件 §5.9） |
| 精算と履歴 | `settlements` / `settlement_*` | 精算ウィザード（要件 §5.3）・履歴（要件 §5.6） |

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
| `sweep_rule` | TEXT | `IN ('savings_only','fixed','ratio')` | スイープ配分ルールの種類（`savings_only` = 全額貯金）［要件 §5.4］ |
| `sweep_repay_label` | TEXT | NULL 可 | 追加返済先の名称（例：`借入返済`）。`fixed` / `ratio` のとき必須［要件 §5.4、仮定 A5］ |
| `sweep_repay_fixed` | INTEGER | NULL 可, `>= 0` | `fixed` のときの追加返済額 |
| `sweep_repay_ratio_bp` | INTEGER | NULL 可, `BETWEEN 0 AND 10000` | `ratio` のときの追加返済比率 |
| `updated_at` | TEXT | NOT NULL | |

表全体に `CHECK` を付け、`sweep_rule` に応じて以下の整合性を強制する。

- `savings_only`：`sweep_repay_label`・`sweep_repay_fixed`・`sweep_repay_ratio_bp` はすべて NULL
- `fixed`：`sweep_repay_label` が非 NULL かつ空文字不可（`length(trim(sweep_repay_label)) > 0`）、`sweep_repay_fixed` が非 NULL、`sweep_repay_ratio_bp` は NULL
- `ratio`：`sweep_repay_label` が非 NULL かつ空文字不可、`sweep_repay_ratio_bp` が非 NULL、`sweep_repay_fixed` は NULL

こうすると「比率モードなのに比率や返済先名が未設定」という状態を DB が受け付けない。

### 3.2 `categories`（支出カテゴリ）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `name` | TEXT | NOT NULL, UNIQUE | 例：食費・日用品・昼ごはん・交通費 |
| `monthly_allocation` | INTEGER | NULL 可, `>= 0` | カテゴリ内訳（例：食費 30,000）［要件 §5.4］ |
| `counts_toward_daily_cap` | INTEGER | `IN (0,1)` | 1日キャップの対象か（例：食費・日用品は 1）［要件 §5.4］ |
| `default_envelope_id` | INTEGER | NULL 可, FK → `external_envelopes.id` | 既定の支払先。NULL はデビット［要件 §5.2］ |
| `default_own_share_bp` | INTEGER | `BETWEEN 0 AND 10000`, 既定 10000 | 既定の本人分担率［要件 §5.2］ |
| `sort_order` | INTEGER | NOT NULL | 入力画面での並び順 |
| `archived_at` | TEXT | NULL 可 | |

内訳の合計が `settings.variable_budget` と一致することは DB で強制しない。内訳は目安なので、合計の不一致は画面で警告すれば足りると考える［仮定 A6］。

既定の支払方法に「他者の立替」は持たせない。他者が払うかどうかは買い物ごとに決まり、カテゴリでは決まらないと考えるためである［仮定 A11］。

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

### 3.4 `recurring_costs`（定期支出・固定費）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `name` | TEXT | NOT NULL | 例：家賃・電気代・水道代・サービスA・借入最低返済・奨学金 |
| `cost_group` | TEXT | `IN ('living','subscription','debt_minimum','other')` | 区分（生活費／サブスク／最低返済／その他）［要件 §5.4、仮定 A7］ |
| `kind` | TEXT | `IN ('fixed','annual_reserve','variable','occasional')` | 発生・確定パターン［要件 §4・§5.4］ |
| `amount` | INTEGER | NULL 可, `>= 0` | 基準額（全額）。`fixed` は月額、`annual_reserve` は年額、`variable` / `occasional` は任意の目安額 |
| `renewal_month` | INTEGER | NULL 可, `BETWEEN 1 AND 12` | `annual_reserve` のときの更新月。`annual_reserve` なら必須、それ以外は NULL |
| `payer` | TEXT | `IN ('self','other')` | 支払者［要件 §5.4］ |
| `own_share_bp` | INTEGER | `BETWEEN 0 AND 10000`, 既定 10000 | 本人分担率［要件 §5.4］ |
| `sort_order` | INTEGER | NOT NULL | |
| `archived_at` | TEXT | NULL 可 | 完済・解約後に非表示化［要件 §5.4］ |

`kind`（発生・確定パターン）の意味は次のとおりとする［要件 §4・§5.3-2］。

- `fixed`（毎月定額）：毎月必ず同額が発生する。精算開始時は既定額（`amount`）で確定済みとして折りたたみ表示し、例外月のみ上書きできる。
- `annual_reserve`（年払い積立）：年額（`amount`）と更新月（`renewal_month`）を持ち、月割り積立額 `ceil(amount ÷ 12)` を毎月の固定費として計上する［要件 §6 端数処理ルール］。積立額は計算で求まるため列として持たない。精算開始時は確定済みとして折りたたみ表示する。
- `variable`（毎月変動）：毎月必ず発生するが金額が変動する（例：電気代、ガス代）。精算時は未確定状態で強調表示し、金額の確定を必須とする。
- `occasional`（不定期・発生時のみ）：発生しない月がある（例：隔月の水道代、不定期の請求）。精算開始時は既定で「今月なし（0円確定）」とし、発生月のみ金額を入力する。

表全体に `CHECK` を付け、`kind` ごとに `(amount, renewal_month)` の組み合わせを強制する。
- `kind = 'fixed'`：`amount IS NOT NULL AND renewal_month IS NULL`
- `kind = 'annual_reserve'`：`amount IS NOT NULL AND renewal_month IS NOT NULL`
- `kind IN ('variable','occasional')`：`renewal_month IS NULL`（`amount` は目安額として NULL 可）

借り入れおよび奨学金の最低返済額は別テーブル（`loans`）に分けず、`cost_group = 'debt_minimum'`, `kind = 'fixed'` として本テーブルに統合する［要件 §5.4］。残高・金利は管理せず、完済時は `archived_at` でアーカイブする。スイープからの追加返済先の名称と配分ルールは `settings` に持つ（本書 §3.1）。

分担の例：家賃は `payer = 'other'`・`own_share_bp = 5000`、光熱費は `payer = 'self'`・`own_share_bp = 5000`、最低返済は `payer = 'self'`・`own_share_bp = 10000` になる［要件 §2］。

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
| `amount` | INTEGER | `> 0` | 全額［要件 §4 設計原則、未決 Q7］ |
| `category_id` | INTEGER | FK → `categories.id`, NOT NULL | ［要件 §5.2］ |
| `payment_kind` | TEXT | `IN ('debit','external','other_advance')` | 支払方法。`other_advance` は他者の立替［要件 §5.2］ |
| `envelope_id` | INTEGER | NULL 可, FK → `external_envelopes.id` | 外部払いの枠 |
| `own_share_bp` | INTEGER | `BETWEEN 0 AND 10000` | 本人分担率（記録時点の値）［要件 §5.2］ |
| `memo` | TEXT | NULL 可 | 用途メモ［要件 §5.2・§5.7］ |
| `source` | TEXT | `IN ('web','shortcut')` | 登録経路［要件 §5.2］ |
| `client_request_id` | TEXT | NULL 可, UNIQUE | ショートカットの二重送信対策［仮定 A8］ |
| `created_at` / `updated_at` | TEXT | NOT NULL | |

- 表全体の `CHECK`：`envelope_id` は `payment_kind = 'external'` のときだけ非 NULL とする。「外部払いなのに枠がない」行や「デビットなのに枠がある」行を DB が拒否する。
- `own_share_bp` はカテゴリの既定値を写して入れる。カテゴリの既定を後で変えても、記録済みの支出の負担は変わらない［要件 §4 設計原則］。
- `envelope_id` が NULL かどうかだけで支払方法を表すこともできる。だが他者の立替を加えると 3 値になり、NULL では表せない。判別共用体とも対応させやすいため、`payment_kind` を明示する。
- インデックス：`(period_id, payment_kind)`（ダッシュボードと見込み精算額の集計）、`(occurred_on)`（明細出力の期間指定）。

### 4.3 `debit_top_ups`（途中補充）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `period_id` | INTEGER | FK → `periods.id`, NOT NULL | |
| `occurred_on` | TEXT | NOT NULL | |
| `amount` | INTEGER | `> 0` | メイン → デビットの移動額［要件 §5.2］ |
| `memo` | TEXT | NULL 可 | |
| `created_at` | TEXT | NOT NULL | |

要件上、デビットへの資金移動は `メイン → デビット` の 1 種類しかないため、汎用の「振替」テーブルにはしない［要件 §5.2］。

### 4.4 `reimbursement_payments`（立替精算の記録）

他者との立替精算の実額を、時期を問わず 1 回ずつ記録する［要件 §5.9］。

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `period_id` | INTEGER | FK → `periods.id`, NOT NULL | 記録した期間。精算差額はこの期間の精算で計上する |
| `paid_on` | TEXT | NOT NULL | 振込日。キャッシュフロービューの日付［要件 §5.6］ |
| `actual_amount` | INTEGER | NOT NULL | 実額。本人→他者が正、他者→本人が負 |
| `reserve_before` | INTEGER | NOT NULL | 差し引く直前の精算待ち積立の残高（写し） |
| `difference` | INTEGER | NULL 可 | 精算差額。本人が記録を選んだときだけ入る［要件 §5.9］ |
| `memo` | TEXT | NULL 可 | |
| `created_at` | TEXT | NOT NULL | |

- `difference` を入れるときは `difference = actual_amount − reserve_before` であることを `CHECK` で強制する［要件 §6 分担と見込み精算額］。
- 精算待ち積立の残高は列として持たず、`Σ 完了した精算の見込み精算額 − Σ 立替精算の実額 + Σ 精算差額` で求める。精算差額を記録した直後は、この式がちょうど 0 になる。
- 残高を列で持たないのは、同じ情報を 2 か所に書くと、片方だけ更新して食い違う失敗が起きるためである。`reserve_before` は計算に使う値ではなく、精算差額の根拠を後から確かめるための写しである。

## 5. 精算と履歴

### 5.1 `settlements`（月次精算）

1 期間につき 1 件。ウィザードの途中保存（中断・再開）と、完了後の履歴を兼ねる［要件 §5.3］。

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `period_id` | INTEGER | FK, UNIQUE, NOT NULL | 締める期間 |
| `status` | TEXT | `IN ('draft','completed')` | |
| `current_step` | INTEGER | `BETWEEN 1 AND 6` | 再開位置［要件 §5.3］ |
| `salary` | INTEGER | NULL 可, `>= 0` | ステップ1 |
| `extra_income` | INTEGER | `>= 0`, 既定 0 | 臨時収入［要件 §5.3-1］ |
| `extra_income_memo` | TEXT | NULL 可 | |
| `debit_actual_balance` | INTEGER | NULL 可 | ステップ3 の月末実残高 |
| `next_variable_budget` | INTEGER | NULL 可, `>= 0` | 来月の変動費枠（確定時の写し） |
| `debit_spent` | INTEGER | NULL 可 | 計算結果：デビット支払い実績 |
| `unrecorded_amount` | INTEGER | NULL 可 | 計算結果：未記録分（負もありうる）［未決 Q6］ |
| `reimburse_from_costs` | INTEGER | NULL 可 | 計算結果：定期支出側の見込み精算額 |
| `reimburse_from_expenses` | INTEGER | NULL 可 | 計算結果：日次記録側の見込み精算額 |
| `reimburse_difference_total` | INTEGER | NULL 可 | 計算結果：この期間に記録した精算差額の合計 |
| `main_surplus` | INTEGER | NULL 可 | 計算結果：メイン口座の余り |
| `variable_surplus` | INTEGER | NULL 可 | 計算結果：変動費の余り |
| `total_sweep` | INTEGER | NULL 可 | 計算結果：総スイープ額（負は赤字） |
| `started_at` / `completed_at` | TEXT | `completed_at` は NULL 可 | |

- `status = 'completed'` のときは、入力列と計算結果列がすべて非 NULL であることを `CHECK` で強制する。下書き中は未入力を許す。
- 見込み精算額は `reimburse_from_costs + reimburse_from_expenses` である［要件 §6］。合計は列にせず、内訳の 2 列から求める。
- 計算結果を保存するのは、履歴（要件 §5.6）を「当時の計算」のまま残すためである。入力から毎回再計算する方式だと、将来計算式を直したときに過去の履歴まで変わる。代わりに、入力と結果が食い違う余地が生まれる。これは、結果を書くのを精算完了の 1 回だけにし、完了後は更新しないことで抑える。

### 5.2 `settlement_cost_lines`（精算時の定期支出・臨時固定費の行）

ステップ2 で確認・修正した定期支出および臨時固定費を写す。

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `settlement_id` | INTEGER | FK → `settlements.id`, NOT NULL | |
| `source` | TEXT | `IN ('recurring_cost','adhoc')` | 行の出どころ［要件 §4・§5.3-2］ |
| `recurring_cost_id` | INTEGER | NULL 可, FK → `recurring_costs.id` | `source = 'recurring_cost'` のとき必須、`adhoc` のとき NULL |
| `rule_kind` | TEXT | NULL 可, `IN ('fixed','annual_reserve','variable','occasional')` | 精算開始時点の発生パターンの写し（`recurring_cost` のとき必須、`adhoc` のとき NULL） |
| `cost_group` | TEXT | NULL 可, `IN ('living','subscription','debt_minimum','other')` | 精算時点の区分の写し（`recurring_cost` のとき必須、`adhoc` のとき NULL） |
| `name` | TEXT | NOT NULL | 名称の写し |
| `amount` | INTEGER | NULL 可, `>= 0` | 今月の実績額（全額）。下書き中の未確定 `variable` は NULL 可 |
| `payer` | TEXT | `IN ('self','other')` | 支払者の写し。臨時固定費は `self` |
| `own_share_bp` | INTEGER | `BETWEEN 0 AND 10000` | 本人分担率の写し |
| `own_amount` | INTEGER | NULL 可, `>= 0` | 計算結果：本人負担額。`confirmed = 1` なら非 NULL |
| `confirmed` | INTEGER | `IN (0,1)`, NOT NULL | 確定済みフラグ［要件 §5.3-2］ |
| `sort_order` | INTEGER | NOT NULL | |

- 表全体の `CHECK`：
  - `source = 'recurring_cost'` なら `recurring_cost_id`・`rule_kind`・`cost_group` が非 NULL、`adhoc` ならすべて NULL。
  - `confirmed = 1` なら `amount IS NOT NULL`（未確定の行を確定扱いにしない）。
- 履歴の内訳（家賃の本人分・本人が支払った項目の他者分）は、この表の `payer`・`amount`・`own_amount` から出せる［要件 §5.3-2・§5.6］。
- 精算下書きの生成時、各行の初期状態は次のとおりとする［要件 §5.3-2］。
  - `fixed`：既定額で `confirmed = 1`（折りたたみ表示）
  - `annual_reserve`：`ceil(年額 ÷ 12)` で `confirmed = 1`（折りたたみ表示）
  - `variable`：`amount = NULL`, `confirmed = 0`（入力確定を必須とする。確定操作で `confirmed = 1` になる）
  - `occasional`：`amount = 0`, `confirmed = 1`（既定「今月なし（0円確定）」。発生月のみオンにして金額を上書きする）
  - `adhoc`：追加時に金額入力を必須とし `confirmed = 1` で登録する（導入初月の「前月分の未払クレカ請求」等）
- `settlements.status = 'completed'` へ遷移するときは、配下の全行が `confirmed = 1`（特に `variable` の未入力がないこと）をドメイン層・API 層で検証する。
- ステップ2 画面で表示する「`variable` の前月実績」および「`occasional` の前月 0 円ヒント（今月請求の可能性あり）」は、直前の完了済み精算の `settlement_cost_lines` を `recurring_cost_id` で引いて取得できるため、専用の列は持たない［要件 §5.3-2］。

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
| `kind` | TEXT | `IN ('debit_refill','extra_repayment','savings','savings_withdrawal')` | 振替の種類［要件 §5.3-5］ |
| `label` | TEXT | NULL 可 | `extra_repayment` のとき `settings.sweep_repay_label` の写しを必須、それ以外は NULL |
| `amount` | INTEGER | `>= 0` | ［未決 Q3］ |
| `checked_at` | TEXT | NULL 可 | 銀行アプリで実行済みにした時刻 |
| `sort_order` | INTEGER | NOT NULL | |

- `extra_repayment` はスイープからの追加返済であり、最低返済額はステップ2（`settlement_cost_lines`）で計上済みのため含まない［要件 §5.3-5］。
- `settings.sweep_rule = 'savings_only'` のときは `extra_repayment` 行を作らない。
- `savings_withdrawal` は赤字時の「貯金口座 → メイン口座（補填）」である［要件 §5.3-5］。
- 赤字時の追加返済（ルール設定時）・貯金は、要件どおり `amount = 0` の行として出す。
- 精算待ち積立はメイン口座にプールするだけで振替が要らないため、この表には行を作らない［要件 §5.3-2］。

## 6. 仮定の一覧

| ID | 仮定 | 崩れたときの影響 |
| :--- | :--- | :--- |
| A1 | マスタの過去時点の値を参照する機能は不要。精算の写しで履歴は足りる | マスタに適用開始日を持たせる改修が要る |
| A2 | （欠番。年利の管理を廃止したため削除） | |
| A3 | 日付は日本時間の暦日で扱う | 日付境界の計算を見直す |
| A4 | 精算完了後の期間の支出は編集させない | 編集を許すなら、精算結果の再計算方針が要る |
| A5 | スイープの追加返済先は最大 1 件（`settings.sweep_repay_label` で管理） | 複数の借入先へスイープ配分するなら配分ルール表が要る |
| A6 | カテゴリ内訳の合計と月枠の一致は強制しない | 強制するなら保存時の検証を追加する |
| A7 | 定期支出の区分（`cost_group`）は `living` / `subscription` / `debt_minimum` / `other` の 4 種で足りる | 区分を追加する（`never` 網羅性チェックで漏れを検出できる） |
| A8 | ショートカットは二重送信しうるので、任意の `client_request_id` で重複を弾く | 不要なら列を削る |
| A9 | `occasional` で今月請求なしの項目も `amount = 0, confirmed = 1` の行として残し、次月ヒント参照に使う | 行を作らない方式にしても計算結果は同じ |
| A10 | 外部払いの記録漏れ額を振り返りたい | 不要なら `recorded_total` を削る |
| A11 | カテゴリの既定の支払方法に「他者の立替」は要らない | 要るなら `categories` に既定の支払方法の列を足す |
| A12 | 未記録分（要件 §5.3-3）と外部払いの実績修正分は、本人分担率 100% として扱う | 分担のある支出の記録漏れは精算差額でしか拾えない |

## 7. 未決事項（利用者の判断を待つもの）

各項目に、草案で採った仮の答え（仮説）を添える。

- **Q1 支出がどの期間に属するかを何で決めるか**
  - 仮説：登録時点で開いている期間に `period_id` で紐づける。
  - 理由：25日の精算より前に使った分は、日付が 25日でも前の期間に入るのが自然だと考える。日付の範囲で決めると、給料日当日がどちらの期間か曖昧になる。
  - 代償：精算の下書き中に登録した支出は前の期間に入るため、ステップ4 の初期値が途中で変わりうる。
- **Q2（解決済み）折半の定期支出は、どの額を登録するか**
  - 要件変更（PR #7）で、全額を登録し、支払者と本人分担率を属性で持つと決まった。端数は本人負担額を 1円未満切り捨てとする。
- **Q3 来月補充額がマイナスになったときの扱い**
  - 起こる例：月枠 50,000円で、途中補充をしたが使わず、月末実残高が 52,000円になった場合。補充額は `50,000 − 52,000 = −2,000円` になる。
  - 要件に記述がない。仮説は「デビット → メインへ 2,000円戻す」振替を出すことである。この場合は `kind` に `debit_return` を追加する。
- **Q4 配分ルールの端数と上限**
  - 比率指定で 1円未満が出たとき、追加返済と貯金のどちらに寄せるか（仮説：追加返済を切り捨て、残りを貯金）。
  - 固定額指定で総スイープ額が固定額を下回るとき（仮説：追加返済は総スイープ額までに抑え、貯金は 0円）。
- **Q5（解決済み）チェックリストの「借入返済」は最低返済額か、追加の返済か**
  - 要件変更（PR #4・PR #6）で、最低返済額は定期支出マスタ（`cost_group = 'debt_minimum'`）としてステップ2 で毎月差し引くと明記された。よって、チェックリストの追加返済（`extra_repayment`）はスイープからの追加返済のみである。
- **Q6 未記録分を明細出力（要件 §5.7）に含めるか**
  - 仮説：「未記録分」という行として含める。含めないと、明細の合計が実際の支出より少なくなるためである。
- **Q7 返金・取消をどう記録するか**
  - 草案は `amount > 0` とし、取消は行の削除で表す。返金をマイナスの支出として記録したい場合は制約を変える。
- **Q8 期間の途中で外部払い枠の金額を変えたとき、ダッシュボードに即時反映するか**
  - 仮説：即時反映する（マスタを直接読む）。精算時に `settlement_envelope_lines` へ写すので、履歴には影響しない。
- **Q9 年払いの積立額を「残高」として追跡するか**
  - 仮説：初期版では追跡しない。要件は「メイン口座にそのままプールして相殺する」としているため［要件 §4 設計原則］。
- **Q10 光熱費の「その月」を、請求月で数えるか使用月で数えるか**
  - 仮説：請求月で数える。つまり、精算ウィザードを実行する時点で金額が確定している請求を、その月の定期支出として入力する。
  - 理由：25日の時点では、当月の使用分の請求額はまだ分からない。使用月で数えると、請求が届くまで精算を確定できなくなる。外部の立替管理システムと月がずれても、積立の繰り越しで吸収できる［要件 §5.9］。
  - 代償：負担ビューで見た「ある月の光熱費」は、実際にはその 1〜2 か月前の使用分になる。
- **Q11 明細出力（要件 §5.7）の金額は全額か本人負担額か**
  - 仮説：全額を出し、分担率が 100% 未満の行だけ本人負担額を併記する。
  - 理由：チャット相談では「何にいくら使ったか」と「自分の負担はいくらか」の両方が要ると考える。なお、要件は支払方法を出さないと定めている。「他者の立替」も支払方法なので出力しない。

## 8. ドメイン層との対応（実装時の指針）

- `src/db/` のリポジトリは、DB の行を Zod で検証したうえで、Branded Types を持つドメイン型へ変換して返す。本人分担率と配分比率は `ShareBp`・`RatioBp` のような型にし、円の金額と混ざらないようにする［architecture §3.2］。
- 本人負担額・見込み精算額・精算差額・精算待ち積立の残高は、`src/domain/` の純粋関数で計算する。
- 定期支出の発生・確定パターンはドメイン層で判別共用体 `RecurringCostRule`（`fixed` / `annual_reserve` / `variable` / `occasional`）として表現し、`settlement_cost_lines` の初期状態生成や未確定チェックを行う。
- 計算結果（本書 §5.1 の結果列・§5.4 の振替）は `src/domain/` の純粋関数が作る。DB 層は計算をしない。
- `status`・`kind`・`rule_kind`・`cost_group`・`sweep_rule`・`payer`・`payment_kind` などの列挙値は、ドメイン層で判別共用体にし、`never` で網羅性を検査する。
