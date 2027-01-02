# ぽいっとすいーぷ（poitto） DBスキーマ・ドメインモデル定義

作成：2026-12-04（草案。決定事項は本書 §8 を参照）
改訂：2026-12-06（外部払い実績の上限を 1兆円へ変更、合計上限の扱い、初回セットアップと初回精算、下書き再開時のマスタ反映、およびトリガーによる整合性保護を反映）
改訂：2026-12-08（マスタ一覧の同時更新検知用の版列とトリガー、およびショートカット既定カテゴリとアーカイブの整合性保護トリガーを反映）
改訂：2026-12-09（PR #45 の `settlements`・`settlement_cost_lines` 実装に合わせて CHECK 制約と下書き再開時の反映タイミングを反映）
改訂：2026-12-10（PR #60 のマイグレーション 0004 に合わせて、`settlement_transfers` と精算完了時の照合トリガーを反映）
改訂：2026-12-11（マイグレーション 0005 の `push_subscriptions` に合わせて、再登録と無効な購読の削除の扱いを反映）
改訂：2026-12-11（マイグレーション 0006 の `cycles.reflection_started`・`reflection_deliveries` と、振り返り通知の配信記録を反映）
改訂：2026-12-28（マイグレーション 0002 の `settlement_unreflected_costs` と、ステップ 3・直近精算取り消しでの扱いを反映）
改訂：2026-12-29（マイグレーション 0003 の `expenses.from_savings` と、貯金口座との振替の扱いを反映）
改訂：2026-12-31（マイグレーション 0004 のまとめ払い積立の間隔・引き落とし月の年の列追加と CHECK 制約を反映）
改訂：2027-01-02（まとめ払いの積立残高で、引き落とし日の当日に精算した回の積立も数えることを反映）

本ドキュメントは、Cloudflare D1（SQLite）上のテーブル定義と、それぞれが要件のどこに対応するかを定める。業務要件と計算式の正本は [要件定義書](requirements.md)、技術構成と型規約の正本は [アーキテクチャ・開発ガイドライン](architecture.md) であり、ここでは転記せず節番号で参照する。前提とする要件は、2027-01-02 時点の要件定義書である。

## 0. この草案の読み方

各設計判断には、根拠の種類を次の記号で付ける。

- **［要件 §x］**：要件定義書に書かれている事実に基づく判断。
- **［architecture §x］**：アーキテクチャ・開発ガイドラインに書かれている事実に基づく判断。
- **［仮定 Ax］**：文書からは決まらないため、草案作成者が置いた仮定。本書 §7 に一覧がある。
- **［決定 Qx］**：草案時点で未決とし、利用者が判断した事項。本書 §8 に一覧がある。

節番号は、「要件 §x」なら要件定義書の節、「本書 §x」ならこの文書の節を指す。

## 1. 設計方針

### 1.1 マスタは「現在の設定」、精算は「その時点の写し」を持つ
予算マスタ（定期支出・カテゴリ・変動費枠・配分ルール）は、画面から何度でも書き換えられる現在の設定として持つ。一方、精算（要件 §5.3）は、確定時点の金額をすべて自分の行に写し取って保存する。

こうする理由は、マスタの編集が確定済みの精算履歴に影響しないと要件が定めているためである［要件 §5.4］。たとえば家賃を 60,000円から 62,000円に変えても、過去の精算履歴の定期支出は 60,000円のまま残る。

マスタを適用開始日つきで履歴管理する方式（effective dating）は採らない。過去時点のマスタを参照する機能が要件にないためである［仮定 A1］。

### 1.2 期間は日付ではなく「精算サイクル」の行で区切る
要件は、期間を日付ではなく「前回精算〜今回精算」の給料1サイクルで区切ると定めている［要件 §4 設計原則］。そこで、サイクルを `cycles` テーブルの行として持ち、支出をサイクルに紐づける。精算日当日の支出でも、精算の完了前に記録したものは今のサイクルに入る［要件 §5.3］。

このため、本書は暦月を区切りに使わない。要件の「今月」「来月」「月枠」は、それぞれ「今のサイクル」「次のサイクル」「1 サイクルあたりの枠」を指す［要件 §4 用語］。列名にも `monthly` を使わない。暦の年月が出てくるのは、給料日、定期支出の引き落とし日、まとめ払い積立の引き落とし月の 3 か所だけである（本書 §3.1.1・§3.4）。

### 1.3 金額・率はすべて整数で持つ
- 金額は `INTEGER`（円）で持つ［要件 §6 端数処理ルール］。
- 追加返済の比率は `INTEGER` のベーシスポイント（1 = 0.01%、10000 = 100%）で持つ。配分額は `floor(総スイープ額 × 比率bp ÷ 10000)` で、浮動小数点を使わずに計算できる［要件 §6］。
- 各金額の下限（1 以上／0 以上／符号付き）と、入力する金額の上限（`<= 100000000`）は、要件 §6 の「金額の制約」に従って `CHECK` で強制する。計算結果の列（符号付き）には上限の `CHECK` を付けない。
- 合計の上限（1兆円）［要件 §6 合計の上限］は DB 制約では強制せず、入力時にユースケース層で判定する。判定から書き込みまでの間に別リクエストが割り込むと上限をわずかに超える可能性はあるが、1兆円は家計の実運用で到達しない水準のため許容する（2026-12-06 決定）。

### 1.4 日付と時刻
- 支出日などの「日付」は `TEXT` の `YYYY-MM-DD` で持ち、JST（Asia/Tokyo）の暦日とする［要件 §6・§7］。
- 作成・更新・完了などの時刻は `TEXT` の ISO 8601（UTC）で持つ。画面と通知の判定では JST に変換する。

### 1.5 列挙値は TEXT ＋ CHECK 制約で持つ
SQLite には列挙型がないため、`TEXT` 列に `CHECK (col IN (...))` を付ける。Drizzle の `text({ enum: [...] })` は TypeScript の型を絞るだけで DB 制約を作らないため、`check()` を併記する。読み出し時は Zod で検証してからドメイン型へ変換する［architecture §2・§3］。

### 1.6 編集と削除の扱い
- 支出は、今のサイクル（未精算）に属するものだけ修正・削除できる。確定済みサイクルの行に対する変更は API 層で拒否し、DB 側でもトリガーで防止する（本書 §4.5）［要件 §5.2］。
- マスタ（カテゴリ・定期支出・カード）は、過去の行から参照されるため物理削除しない。`archived_at` を入れて画面から隠す［要件 §5.4］。

### 1.7 NULL と外部キーの共通ルール
- 表で「NULL 可」と書いていない列には、すべて `NOT NULL` を付ける。SQLite の `CHECK (col >= 0)` や `CHECK (col IN (...))` は、NULL を拒否しないためである。
- 「空文字不可」と書いた TEXT 列は、`CHECK (length(trim(col)) > 0)` で空白だけの値も拒否する。
- 外部キーは、すべて `ON DELETE RESTRICT`（既定の動作）とし、`CASCADE` を使わない。子の行が残っているのに親を消す操作は、DB がエラーにする。D1 が外部キー制約を既定で検査することは、実装時に確かめる。
- SQLite は外部キー列にインデックスを自動で作らない。本書で別にインデックスを挙げていない外部キー列（`categories.budget_box_id`・`cycle_budget_boxes.budget_box_id`・`settlement_cost_lines.settlement_id`・`settlement_balances.settlement_id`・`settlement_transfers.settlement_id`）にも、インデックスを張る。

## 2. 全体像

```mermaid
erDiagram
  budget_boxes ||--o{ categories : "属する"
  budget_boxes ||--o{ cycle_budget_boxes : "写し元"
  cycles ||--o{ cycle_budget_boxes : "サイクルの枠"
  cycles ||--o{ expenses : "含む"
  cycles ||--o| settlements : "締める"
  categories ||--o{ expenses : "分類"
  categories |o--o| settings : "ショートカットの既定"
  settlements ||--o{ settlement_cost_lines : "定期支出・臨時"
  settlements ||--o{ settlement_balances : "写した残高"
  settlements ||--o{ settlement_unreflected_costs : "未反映の定期支出"
  settlements ||--o{ settlement_transfers : "振替"
  recurring_costs |o--o{ settlement_cost_lines : "写し元"
  recurring_costs ||--o{ settlement_unreflected_costs : "対象"
  cards |o--o{ settlement_balances : "写し元"
  cycles ||--o{ reflection_deliveries : "振り返りの配信先"
  push_subscriptions ||--o{ reflection_deliveries : "配信先"
```

テーブルは役割で 4 群（計 15 テーブル）に分かれる。

| 群 | テーブル | 役割 |
| :--- | :--- | :--- |
| マスタ | `settings` / `budget_boxes` / `categories` / `recurring_costs` / `cards` | 予算マスタ（要件 §5.4）。現在の設定 |
| 日次の記録 | `cycles` / `cycle_budget_boxes` / `expenses` | ダッシュボード（要件 §5.1）と記録（要件 §5.2） |
| 精算と履歴 | `settlements` / `settlement_cost_lines` / `settlement_balances` / `settlement_unreflected_costs` / `settlement_transfers` | 精算ウィザード（要件 §5.3）・履歴（要件 §5.6） |
| 通知 | `push_subscriptions` / `reflection_deliveries` | Web Push の購読情報と、振り返り通知の配信記録（要件 §5.8、architecture §4.1） |

次のものは DB に持たない。

- API トークンと VAPID の鍵：Workers Secrets で管理する［architecture §4.2］。
- 国民の祝日・振替休日の表：コード（`src/domain/calendar/`）に持ち、年に 1 回更新する［要件 §7］。

## 3. マスタ

### 3.1 `settings`（単一行の全体設定）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK, `CHECK (id = 1)` | 単一行を保証する |
| `default_salary` | INTEGER | `>= 0` | 精算ステップ1の初期値［要件 §5.3-1］ |
| `payday` | INTEGER | `BETWEEN 1 AND 31` | 給料日（毎月の日。例：25）。その月にない日は月末日として扱い、土日祝の前倒しは扱わない［要件 §5.4］ |
| `reminder_offset_days` | INTEGER | `BETWEEN 0 AND 27` | 給料日から精算目安日までの日数 N（例：3）。通知と予算の日数計算にだけ使い、締め日としては使わない［要件 §4 設計原則・§5.4］ |
| `push_enabled` | INTEGER | `IN (0,1)` | プッシュ通知の有効／無効［要件 §5.4］ |
| `shortcut_default_category_id` | INTEGER | NULL 可, FK → `categories.id` | ショートカットでカテゴリを省略したときの既定カテゴリ［要件 §5.2・§5.4、決定 Q3、Q5］ |
| `sweep_rule` | TEXT | `IN ('savings_only','fixed','ratio')` | 配分ルール。`savings_only` は全額貯金［要件 §5.4・§6］ |
| `sweep_repay_label` | TEXT | NULL 可 | 追加返済先の名称。MVP では最大 1 件［要件 §5.4］ |
| `sweep_repay_fixed` | INTEGER | NULL 可, `>= 1` | `fixed` のときの追加返済額［要件 §6 金額の制約］ |
| `sweep_repay_ratio_bp` | INTEGER | NULL 可, `BETWEEN 0 AND 10000` | `ratio` のときの追加返済比率 |
| `budget_box_revision` | INTEGER | NOT NULL, 既定 0, `>= 0` | 予算の枠の一覧の同時更新を検知する版番号（更新のたびに +1。本書 §4.4） |
| `category_revision` | INTEGER | NOT NULL, 既定 0, `>= 0` | カテゴリ一覧の同時更新を検知する版番号（更新のたびに +1。本書 §4.4） |
| `recurring_cost_revision` | INTEGER | NOT NULL, 既定 0 | 定期支出マスタ一覧の同時更新を検知する版番号（更新のたびに +1。本書 §4.4） |
| `card_revision` | INTEGER | NOT NULL, 既定 0, `>= 0` | カード一覧の同時更新を検知する版番号（更新のたびに +1。本書 §4.4） |
| `updated_at` | TEXT | NOT NULL | |

表全体に `CHECK` を付け、`sweep_rule` に応じて次の組み合わせを強制する。こうすると「比率モードなのに比率が未設定」という状態を DB が受け付けない。

- `savings_only`：返済の 3 列はすべて NULL
- `fixed`：名称が非 NULL かつ空文字でない（`length(trim(sweep_repay_label)) > 0`）、固定額が非 NULL、比率は NULL
- `ratio`：名称が非 NULL かつ空文字でない、比率が非 NULL、固定額は NULL

このテーブルの行は、初回セットアップ［要件 §5.9］時に初回サイクル・予算の枠・カードと同一バッチで 1 回だけ作成する（マイグレーションでは初期行を投入しない）。行が存在しない状態は未セットアップとみなす。セットアップ時に入力を求めない列は、要件 §5.9 の既定値（`reminder_offset_days = 3`、`sweep_rule = 'savings_only'`、`push_enabled = 0`）で初期化する。

#### 3.1.1 給料日・精算目安日・給料月の求め方
これらの日付は列に持たず、`settings` とサイクルの開始日から計算する。日付はすべて JST とする［要件 §6］。

- **給料日の実日付**：ある月の給料日は `min(payday, その月の日数)` 日である。
- **精算目安日**：今のサイクルの開始日（`cycles.started_at` の JST の日付）より後で最初に来る給料日に、`reminder_offset_days` を足した日［要件 §5.4］。例：給料日 25日・N=3 で 12月27日に精算を終えたら、次の目安日は 1月28日になる。
- **給料月**：精算を始めた日以前で、直近の給料日が属する年月［要件 §4 用語］。まとめ払い積立の引き落とし月の判定（給料月が登録した引き落とし月から N か月おきに当たるか）に使う（本書 §3.4）。
- **引き落とし日の実日付**：ある月の引き落とし日は `min(charge_day, その月の日数)` 日である（本書 §3.4）。

N の上限 27 は、給料日の間隔が最短 28 日であることから決まる。この範囲なら、目安日が次の給料日を追い越さない。

### 3.2 `budget_boxes`（予算の枠）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `name` | TEXT | NOT NULL, UNIQUE, 空文字不可 | 例：昼ごはん・それ以外 |
| `kind` | TEXT | `IN ('weekday','period')` | 型。`weekday` は平日型、`period` は期間型［要件 §4 用語］ |
| `amount` | INTEGER | `BETWEEN 0 AND 100000000` | `weekday` は 1 日の目安額、`period` はサイクルあたりの額［要件 §5.4・§6］ |
| `sort_order` | INTEGER | NOT NULL | 表示順 |

- 初回セットアップで「昼ごはん」（`weekday`）と「それ以外」（`period`）の 2 行を作る。初期版では行の追加・削除をせず、名前と額だけを変える［要件 §5.4・§8］。後から枠を足すときは、行を足すだけで済む構造にしてある［要件 §7］。
- `amount` を変えても、今のサイクルには影響しない。今のサイクルの枠は `cycle_budget_boxes` に写してあるためである（本書 §4.2）［要件 §5.4］。

### 3.3 `categories`（支出カテゴリ）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `name` | TEXT | NOT NULL, UNIQUE | 例：昼ごはん・食費・外食・日用品・交通費 |
| `budget_box_id` | INTEGER | FK → `budget_boxes.id`, NOT NULL | 属する予算の枠［要件 §4 用語・§5.4］ |
| `sort_order` | INTEGER | NOT NULL | 入力画面での並び順 |
| `archived_at` | TEXT | NULL 可 | |

- カテゴリの枠を変えると、今のサイクルのダッシュボードにもすぐ反映する。ダッシュボードは、支出をこの表の `budget_box_id` で枠ごとに集計する。

### 3.4 `recurring_costs`（定期支出マスタ）

家賃・光熱費・サブスク・まとめ払い積立・最低返済額を 1 つのマスタで持つ［要件 §5.4］。ルームシェアの立替精算額も、ここに「毎月変動」の 1 項目として登録する［要件 §8］。

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `name` | TEXT | NOT NULL | 例：家賃・電気代・立替精算・サービスA・借入最低返済 |
| `cost_group` | TEXT | `IN ('living','subscription','debt_minimum','other')` | 区分（生活費／サブスク／最低返済／その他）［要件 §5.4、仮定 A3］ |
| `kind` | TEXT | `IN ('fixed','annual_reserve','variable','occasional')` | 発生パターン［要件 §4 用語］。`annual_reserve` はまとめ払い積立（N か月に 1 回の支払い。年払いは `interval_months = 12`）を表す |
| `amount` | INTEGER | NULL 可, `>= 0` | 基準額。`fixed` は 1 サイクルあたりの額、`annual_reserve` は 1 回の額、`variable`・`occasional` は任意の目安額 |
| `interval_months` | INTEGER | NOT NULL, 既定 12, `BETWEEN 2 AND 60` | 支払い間隔（N か月ごと）。`annual_reserve` 以外の行では 12 に固定する［要件 §4 用語］ |
| `renewal_year` | INTEGER | NULL 可, `BETWEEN 1900 AND 9999` | `annual_reserve` の引き落とし月の年。`interval_months` が 12 の約数（2・3・4・6・12）のときは月だけで引き落とし月が決まるため NULL、約数でないときは必須 |
| `renewal_month` | INTEGER | NULL 可, `BETWEEN 1 AND 12` | `annual_reserve` のときの引き落とし月（1〜12） |
| `charge_day` | INTEGER | `BETWEEN 1 AND 31` | 引き落とし日（月の日）。まとめ払い積立は引き落とし月のこの日［要件 §4 用語・§5.4］ |
| `sort_order` | INTEGER | NOT NULL | |
| `archived_at` | TEXT | NULL 可 | 完済・解約後に隠す［要件 §5.4］ |

表全体に `CHECK` を付け、`kind` ごとに `amount`・`interval_months`・`renewal_year`・`renewal_month` の組み合わせを強制する。

- `fixed`：`amount` が非 NULL、`interval_months = 12`、`renewal_year`・`renewal_month` は NULL
- `annual_reserve`：`amount >= 1`、`interval_months` は 2〜60 の整数、`renewal_month` が非 NULL［要件 §6 金額の制約］。`interval_months` が 12 の約数（2・3・4・6・12）なら `renewal_year` は NULL、約数でなければ `renewal_year` は 1900〜9999 の整数
- `variable`・`occasional`：`interval_months = 12`、`renewal_year`・`renewal_month` は NULL

`annual_reserve` の 1 サイクルあたりの積立額 `ceil(amount ÷ interval_months)` は計算で求まるため、列として持たない［要件 §6 端数処理ルール］。N で割ってよいのは、精算が給料 1 回につき 1 回で、N か月が N サイクルになるためである。年払いは `interval_months = 12`・`renewal_year = NULL` として同じ列構造で扱う。

引き落とし月のリマインドは、精算の給料月（本書 §3.1.1）が、登録した引き落とし月から `interval_months` か月おきの月に当たるときに出す［要件 §4 用語・§5.3-2］。精算日の暦月で判定しないのは、月初に精算したときに引き落とし月の案内が 1 か月ずれるためである。

### 3.5 `cards`（クレジットカード）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `name` | TEXT | NOT NULL, UNIQUE, 空文字不可 | 例：A カード |
| `sort_order` | INTEGER | NOT NULL | 精算ステップ3 での並び順 |
| `archived_at` | TEXT | NULL 可 | 使わなくなったカードを隠す［要件 §5.4］ |

- アーカイブしていないカードは最大 10 枚とする［要件 §5.4］。数の上限は DB では強制せず、一覧の更新の要求を API の契約で判定する［仮定 A7、domain-design §7.1］。

## 4. 日次の記録

### 4.1 `cycles`（精算サイクル）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `started_at` | TEXT | NOT NULL | 前の精算を完了した時刻。初回は導入時刻 |
| `opening_net_balance` | INTEGER | NOT NULL | 前回の正味残高。初回はセットアップで写した正味残高、2 回目以降は前の精算の `net_balance` の写し［要件 §6］ |
| `expense_change_count` | INTEGER | NOT NULL, 既定 0 | 支出の変更回数（本書 §4.4） |
| `closed_at` | TEXT | NULL 可 | 精算を完了した時刻。NULL のサイクルが「今のサイクル」 |
| `reflection_started` | INTEGER | NOT NULL, 既定 0 | このサイクルの振り返り通知の配信先を、`reflection_deliveries` に固定したか（0／1）（本書 §6.2） |

- 開いているサイクル（`closed_at IS NULL`）は常に 1 件だけとする。部分ユニークインデックスで強制する。
- 精算が完了すると、そのサイクルを閉じ、次のサイクルを作る。次のサイクルの `opening_net_balance` は、その精算の `net_balance` である。同じバッチで、次のサイクルの `cycle_budget_boxes` を作る（本書 §4.2）。
- 「前回の精算日」は、このサイクルの `started_at` の JST の日付である。期間中に引き落とされた定期支出の判定に使う［要件 §6］。

### 4.2 `cycle_budget_boxes`（サイクルの予算の枠）

サイクルの開始時に、予算の枠ごとの額を写す。

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `cycle_id` | INTEGER | PK（`budget_box_id` との複合）, FK → `cycles.id` | |
| `budget_box_id` | INTEGER | PK（`cycle_id` との複合）, FK → `budget_boxes.id` | |
| `kind` | TEXT | `IN ('weekday','period')` | 型の写し |
| `daily_amount` | INTEGER | NULL 可, `BETWEEN 0 AND 100000000` | `weekday` のときの 1 日の目安額の写し。`period` は NULL |
| `cycle_amount` | INTEGER | `>= 0` | このサイクルの枠の額［要件 §6］ |

- `weekday` の `cycle_amount` は、`daily_amount × サイクル内の平日数` である。平日数は、サイクルの開始日から、その時点の次回精算目安日の前日までで数える［要件 §6］。開始時に確定し、あとで給料日の設定を変えても変わらない。
- `period` の `cycle_amount` は、開始時の `budget_boxes.amount` である。初回サイクルだけは、セットアップで入力した額にする［要件 §5.9］。
- 表全体の `CHECK` で、`kind = 'weekday'` なら `daily_amount` が非 NULL、`period` なら NULL を強制する。
- サイクルの変動費の枠は、このサイクルの行の `cycle_amount` の合計である。列には持たない。
- 精算で使う「来月の変動費の枠」は、確定時の `budget_boxes` から計算し、`settlements.next_variable_budget` に写す（本書 §5.1）。次のサイクルの行は、同じ計算で作る。

### 4.3 `expenses`（支出）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `cycle_id` | INTEGER | FK → `cycles.id`, NOT NULL | 所属するサイクル。登録時点で開いているサイクル［要件 §5.3］ |
| `occurred_on` | TEXT | NOT NULL | 支出日（JST）。今日・今週の残りと明細出力に使う |
| `amount` | INTEGER | `BETWEEN 0 AND 100000000` | 支出額。ポイントの分を差し引いた額［要件 §5.2・§6 金額の制約］ |
| `points_used` | INTEGER | `BETWEEN 0 AND 100000000`, 既定 0 | 使ったポイント［要件 §5.2］ |
| `category_id` | INTEGER | FK → `categories.id`, NOT NULL | ［要件 §5.2］ |
| `memo` | TEXT | NULL 可 | 用途メモ［要件 §5.2・§5.7］ |
| `from_savings` | INTEGER | `IN (0,1)`, 既定 0 | 貯金口座が負担する支出か（0／1）。1 なら予算の枠から除き、精算で貯金口座から戻す［要件 §5.2・§6］ |
| `source` | TEXT | `IN ('web','shortcut')` | 登録経路 |
| `client_request_id` | TEXT | NULL 可, UNIQUE | ショートカットの二重送信対策［仮定 A4］ |
| `created_at` / `updated_at` | TEXT | NOT NULL | |

- 表全体の `CHECK` で `amount + points_used >= 1` を強制する。全額ポイントなら `amount = 0` になる［要件 §5.2］。元の金額は `amount + points_used` で求まるので、列に持たない。
- ショートカットからの登録では `points_used = 0` かつ `from_savings = 0` とする［要件 §5.2］。
- 表定義の詳細は [`docs/generated/db/expenses.md`](generated/db/expenses.md) にある。

インデックスは次の 2 つを張る。

- `(cycle_id, category_id)`：ダッシュボードの枠ごとの集計（今日・今週の分も、今のサイクルの中で発生日で絞る［domain-design §3.6］）と、精算の支出合計
- `(occurred_on)`：暦週（月〜日）の合計の上限の判定と、明細出力の期間指定。暦週はサイクルの境目をまたぐことがあるため、サイクルではなく日付で引く［要件 §6 合計の上限］

### 4.4 支出の変更回数

精算のステップ3で残高を入れた後に、支出が追加・修正・削除されたら、残高を無効にして入れ直させる［要件 §5.3-3］。これを判定するために、`cycles.expense_change_count` を持つ。

- そのサイクルの支出の追加・修正・削除のたびに、`expense_change_count` を 1 増やす。
- 精算は、残高を入れた時点の回数を `settlements.balances_change_count` に写す。2 つが一致するときだけ、残高は有効とみなす。
- 時刻の比較で判定しないのは、削除された行は時刻を残さず、検知できないためである。

増やす処理は SQLite のトリガーで行う［決定 Q1］。

### 4.5 トリガーによる事前照合と整合性の保護

Cloudflare D1 は Workers 側から `BEGIN`〜`COMMIT` によるインタラクティブな読み書きトランザクションを実行できない。D1 のバッチ実行は全体が成功するかロールバックされるかを保証するものの、途中で読み取った値に応じて処理を分岐させることはできない。そのため、「事前条件を照合してから書き込む」必要がある次の 4 点については、SQLite トリガー内の `RAISE(ABORT, ...)` で書き込み（バッチの場合は全体）を中断させる。

- **閉じたサイクルへの書き込み防止**：`expenses` に対する追加・修正・削除時、対象サイクルの `closed_at` が NULL でなければ失敗させる。精算完了でサイクルが閉じる瞬間に、ショートカット経由の支出が確定済みサイクルへ紛れ込むのを防ぐ［要件 §5.2］。
- **精算完了時の最新状態照合**（`verify_settlement_completion`）：`settlements.status` を `draft` から `completed` へ更新する際、`balances_change_count` が対象サイクルの `expense_change_count` と一致しなければ失敗させる（本書 §5.1）。照合には `IS NOT` を使うので、片方が NULL の場合も一致しないとみなす。
  - 下書きの入力・明細行や設定の照合はトリガーでは行わず、確定バッチの各文の条件で行う［domain-design §7.5.1］。
- **マスタ一覧の同時更新検知**：`budget_boxes`・`categories`・`recurring_costs`・`cards` の一括更新バッチの先頭で、`settings` の対応する版番号（`budget_box_revision`・`category_revision`・`recurring_cost_revision`・`card_revision`）を「読んだ版 + 1」へ更新する。その前に別の更新が割り込んで版が進んでいれば中断し、バッチ全体を取り消す［domain-design §7.2.1］。
- **ショートカット既定カテゴリとアーカイブの整合性保護**（`settings_shortcut_category_guard`・`categories_shortcut_default_guard`）：
  - `settings.shortcut_default_category_id` を非 NULL に更新するとき、対象カテゴリが存在しないかアーカイブ済みなら中断する。
  - `categories.archived_at` を非 NULL に更新するとき、そのカテゴリが `settings.shortcut_default_category_id` に設定中なら中断する［決定 Q5］。
  - これにより、「設定で既定に選ぶ更新」と「そのカテゴリをアーカイブする更新」が同時に届いても、アーカイブ済みのカテゴリが既定に残らない［domain-design §7.2.3］。

ユースケース層で事前検証を行う処理では、トリガーが事前照合から書き込みまでの割り込みに対する最終防衛線となる。設定の既定カテゴリ更新のように単一の `UPDATE` で完結する処理では、トリガー自体で存在・アーカイブ状態を照合し、失敗理由をアプリ層へ返す。

## 5. 精算と履歴

### 5.1 `settlements`（精算）

1 サイクルにつき 1 件。ウィザードの途中保存（中断・再開）と、完了後の履歴を兼ねる［要件 §5.3］。

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `cycle_id` | INTEGER | FK, UNIQUE, NOT NULL | 締めるサイクル |
| `status` | TEXT | `IN ('draft','completed')` | |
| `current_step` | INTEGER | `BETWEEN 1 AND 5` | 再開位置［要件 §5.3］ |
| `salary` | INTEGER | NULL 可, `BETWEEN 0 AND 100000000` | ステップ1 |
| `extra_income` | INTEGER | `BETWEEN 0 AND 100000000`, 既定 0 | 臨時収入［要件 §5.3-1］ |
| `extra_income_memo` | TEXT | NULL 可 | |
| `balances_change_count` | INTEGER | NULL 可, `>= 0` | ステップ3 で残高を入れた時点の支出の変更回数（本書 §4.4）。NULL は残高が未入力 |
| `next_variable_budget` | INTEGER | NULL 可, `>= 0` | 次のサイクルの変動費の枠（確定時の写し） |
| `net_balance` | INTEGER | NULL 可 | 計算結果：正味残高 |
| `charged_cost_total` | INTEGER | NULL 可, `>= 0` | 計算結果：期間中に引き落とされた定期支出 |
| `previous_outflow` | INTEGER | NULL 可 | 計算結果：前回の外への振替 |
| `expected_net_balance` | INTEGER | NULL 可 | 計算結果：見込みの正味残高 |
| `unrecorded_amount` | INTEGER | NULL 可 | 計算結果：記録漏れ（負も許す）［要件 §6］ |
| `flow_sweep` | INTEGER | NULL 可 | 計算結果：出入りから出したスイープ額 |
| `main_required` | INTEGER | NULL 可, `>= 0` | 計算結果：メイン口座に必要な額 |
| `total_sweep` | INTEGER | NULL 可 | 計算結果：総スイープ額（負は赤字） |
| `debit_refill` | INTEGER | NULL 可 | 計算結果：デビットに移す額（負は余剰回収） |
| `extra_repayment` | INTEGER | NULL 可, `>= 0` | 計算結果：追加返済額 |
| `savings` | INTEGER | NULL 可, `>= 0` | 計算結果：貯金額 |
| `started_at` / `completed_at` | TEXT | `completed_at` は NULL 可 | |

表全体の `CHECK` で、次の 2 点を強制する。

- `status = 'completed'` なら、次の列がすべて非 NULL：`salary`・`balances_change_count`・`next_variable_budget`・計算結果の 11 列（`net_balance`〜`savings`）・`completed_at`。`extra_income_memo` だけは完了後も NULL を許す。
- `status = 'draft'` なら、`next_variable_budget`・計算結果の 11 列・`completed_at` はすべて NULL。これらは完了時に 1 回だけ書く列である。

完了するときは、ステップ3 で入れた残高が現在も有効かを API 層で確認したうえで、DB 側でもトリガーにより再検証する（本書 §4.5）。下書きを中断している間に、ショートカットなどから支出が追加される可能性があるためである。`balances_change_count` がサイクルの `expense_change_count` と一致しなければ、ステップ3 に戻して残高を入れ直させる（本書 §4.4）。

- 計算結果を保存するのは、履歴（要件 §5.6）を「当時の計算」のまま残すためである。入力から毎回再計算する方式だと、将来計算式を直したときに過去の履歴まで変わる。代わりに、入力と結果が食い違う余地が生まれる。これは、結果を書くのを完了時の 1 回だけにし、完了後は更新しないことで抑える。
- `net_balance` は次のサイクルの `opening_net_balance` になる（本書 §4.1）。
- `flow_sweep` と `main_required` を持つのは、メイン口座に必要な額を確保するために総スイープ額を減らしたとき、その差額と理由を履歴でも示すためである［要件 §5.3-4・§6］。
- `extra_repayment` と `savings` を持つのは、0円の振替をチェックリストから省いても、サマリには 0円と表示するためである［要件 §5.3-4］。
- 貯金から出した額（`fromSavingsTotal`）と貯金口座との差し引き（`savingsNet`）は、この表に列として持たない。閉じたサイクルの支出は変わらないため、そのサイクルの `from_savings = 1` の支出合計から毎回集計し、差し引きやメイン口座に残る額を求め直す［domain-design §3.5］。
- 記録漏れの確認（マイナスか 5,000円以上）［要件 §5.3-4］の同意は列に持たない。低い変動費の確認と同じく、確定のリクエストで受け取って検証する［domain-design §7.5.1］。

### 5.2 `settlement_cost_lines`（精算時の定期支出・臨時固定費の行）

ステップ2 で確認・修正した定期支出と臨時固定費を写す。

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `settlement_id` | INTEGER | FK, NOT NULL | |
| `source` | TEXT | `IN ('recurring_cost','adhoc')` | 行の種別。`adhoc` は臨時固定費［要件 §4 用語］ |
| `recurring_cost_id` | INTEGER | NULL 可, FK | `recurring_cost` のとき必須、`adhoc` のとき NULL |
| `rule_kind` | TEXT | NULL 可, `IN ('fixed','annual_reserve','variable','occasional')` | 発生パターンの写し |
| `cost_group` | TEXT | NULL 可, `IN ('living','subscription','debt_minimum','other')` | 区分の写し |
| `name` | TEXT | NOT NULL, 空文字不可 | 名称の写し |
| `charge_day` | INTEGER | NULL 可, `BETWEEN 1 AND 31` | 引き落とし日の写し。`adhoc` は NULL |
| `interval_months` | INTEGER | NOT NULL, 既定 12, `BETWEEN 2 AND 60` | 支払い間隔の写し（N か月ごと）。`rule_kind = 'annual_reserve'` 以外の行では 12 に固定する |
| `renewal_year` | INTEGER | NULL 可, `BETWEEN 1900 AND 9999` | 引き落とし月の年の写し。`rule_kind = 'annual_reserve'` かつ `interval_months` が 12 の約数でないときだけ非 NULL |
| `renewal_month` | INTEGER | NULL 可, `BETWEEN 1 AND 12` | 引き落とし月の写し。`annual_reserve` のときだけ非 NULL |
| `annual_amount` | INTEGER | NULL 可, `>= 1` | 1 回の額の写し。`annual_reserve` のときだけ非 NULL |
| `amount` | INTEGER | NULL 可, `BETWEEN 0 AND 100000000` | このサイクルの実績額。未確定の `variable` は NULL |
| `confirmed` | INTEGER | `IN (0,1)` | 確定済みか［要件 §5.3-2］ |
| `edited` | INTEGER | `IN (0,1)`, 既定 0 | 利用者が手動で金額を上書き・入力したか。下書き再開時にマスタ変更を反映するかの判定に使う［要件 §5.3］ |
| `sort_order` | INTEGER | NOT NULL | |

表全体の `CHECK` で、次の 3 点を強制する。

- `source = 'recurring_cost'` なら `recurring_cost_id`・`rule_kind`・`cost_group`・`charge_day` が非 NULL、`adhoc` ならすべて NULL
- `rule_kind IS 'annual_reserve'`（臨時固定費は `rule_kind` が NULL のため `=` ではなく `IS` で判定する）なら `interval_months` が 2〜60 の整数、`renewal_month`・`annual_amount` が非 NULL で、`interval_months` が 12 の約数（2・3・4・6・12）なら `renewal_year` は NULL、約数でなければ `renewal_year` は 1900〜9999 の整数。それ以外（`adhoc` を含む）なら `interval_months = 12`、`renewal_year`・`renewal_month`・`annual_amount` はすべて NULL
- `confirmed = 1` なら `amount` が 0〜1億円の整数（`BETWEEN 0 AND 100000000`）、`confirmed = 0` なら `amount IS NULL` かつ `edited = 0` かつ `rule_kind = 'variable'`

あわせて `UNIQUE (settlement_id, recurring_cost_id)` を張り、同じ精算に同じ定期支出の行が 2 つできるのを防ぐ。SQLite の `UNIQUE` は NULL どうしを重複とみなさないので、`recurring_cost_id` が NULL の臨時固定費は何行でも作れる。

`charge_day`・`interval_months`・`renewal_year`・`renewal_month`・`annual_amount` を写すのは、精算の計算（期間中に引き落とされた定期支出、まだ引き落とされていない今月の定期支出、まとめ払いの積立残高）を、マスタの今の値ではなく、その精算の時点の値で行うためである［要件 §6］。

下書きを作るときの各行の初期状態は、次のとおりとする［要件 §5.3-2］。

- `fixed`：既定額で `confirmed = 1`
- `annual_reserve`：`ceil(1 回の額 ÷ interval_months)` で `confirmed = 1`
- `variable`：`amount = NULL`、`confirmed = 0`。入力して確定すると `confirmed = 1` になる
- `occasional`：`amount = 0` で `confirmed = 1`（既定は「今月なし」）［仮定 A5］
- `adhoc`：追加時に金額を必須とし、`confirmed = 1` で作る

下書きの再開時は、予算マスタにおける定期支出の変更を応答と見込み計算へ反映する［要件 §5.3］。未確定の行と `edited = 0` の `recurring_cost` 行は最新のマスタ値で再生成し、アーカイブされた定期支出の行は除外、下書きに存在しない使用中の新規定期支出は末尾へ追加する。`confirmed = 1` かつ `edited = 1` の行（アーカイブ済みを含む）と `adhoc` はそのまま維持する。`GET` および既存下書きへの `POST` ではこの再反映結果を DB へ書き込まず、ステップ 2 を保存したときに送信された行の並びで `settlement_cost_lines` を置き換える［domain-design §7.3.2］。

次の 3 つは、過去の完了済み精算の行を `recurring_cost_id` で引いて求める。専用の列は持たない［要件 §5.3-2・§6］。

- `variable` の前回実績（要件の「前月実績」。参考値と、0円・50% 未満の確認ダイアログの判定）
- `occasional` の「今月請求の可能性あり」のヒント（前回の精算で 0円だった項目に出す）
- まとめ払いの積立残高（前回の引き落とし月の引き落とし日以降の精算で差し引いた、その項目の月割り積立額の合計。当日と今回を含む）

### 5.3 `settlement_balances`（精算で写した残高）

ステップ3 で写した残高を、場所ごとに 1 行で持つ［要件 §5.3-3］。

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `settlement_id` | INTEGER | FK, NOT NULL | |
| `place` | TEXT | `IN ('main','debit','suica','paypay','cash','card')` | 残高を写す場所［要件 §4 用語］ |
| `card_id` | INTEGER | NULL 可, FK → `cards.id` | `place = 'card'` のとき必須、それ以外は NULL |
| `name` | TEXT | NULL 可 | `card` のときのカード名の写し。それ以外は NULL |
| `amount` | INTEGER | `BETWEEN 0 AND 100000000` | 残高。`card` は未払い合計（未確定分を含む） |

- 表全体の `CHECK` で、`place = 'card'` なら `card_id` と空文字でない `name` が非 NULL、それ以外ならどちらも NULL であることを強制する。
- 部分ユニークインデックスで、`card` 以外の場所は 1 精算あたり 1 行、`card` はカードごとに 1 行に制限する。
- ステップ3 を保存すると、その精算の行をすべて置き換え、同じバッチで `settlement_unreflected_costs`（本書 §5.3.1）の置き換えと、`settlements.balances_change_count` への `cycles.expense_change_count` の記録を行う。ステップ3 では、5 つの場所と、アーカイブしていないすべてのカードの行がそろっていることを求める。
- 正味残高は、`card` 以外の行の合計から、`card` の行の合計と、まだ反映されていない定期支出の合計（本書 §5.3.1）を引いて求める［要件 §6］。
- 初回セットアップで写した残高は行として残さず、正味残高だけを初回サイクルの `opening_net_balance` に入れる（本書 §4.1）。

#### 5.3.1 `settlement_unreflected_costs`（精算で選んだ未反映の定期支出）

ステップ3 で「写した残高にまだ反映されていない」と選んだ定期支出を、1 項目 1 行で持つ［要件 §5.3-3］。複数の項目を選べるため、`settlements` に列を足さず独立した表に分ける。

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `settlement_id` | INTEGER | PK（`recurring_cost_id` との複合）, FK → `settlements.id`（`ON DELETE RESTRICT`） | 対象の精算 |
| `recurring_cost_id` | INTEGER | PK（`settlement_id` との複合）, FK → `recurring_costs.id`（`ON DELETE RESTRICT`） | 未反映と選んだ定期支出 |

- `recurring_cost_id` にインデックス `settlement_unreflected_costs_recurring_cost` を張る（`settlement_id` は複合主キーの先頭列のため主キーのインデックスを使う）。
- ステップ3 を保存すると、`settlement_balances` と同じバッチで、その精算の行をすべて置き換える。
- 確定済みの精算では、未反映の合計を `settlements` の列として持たない。履歴の表示では、写した残高と保存した `net_balance` の差から求め直す［domain-design §3.5］。

### 5.4 `settlement_transfers`（振替チェックリスト）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `settlement_id` | INTEGER | FK, NOT NULL | |
| `kind` | TEXT | `IN ('debit_refill','debit_return','extra_repayment','savings','savings_withdrawal')` | 振替の種類［要件 §5.3-4］ |
| `label` | TEXT | NULL 可 | `extra_repayment` のときの返済先の名称（写し）。それ以外は NULL |
| `amount` | INTEGER | `>= 1` | 振替額 |
| `checked_at` | TEXT | NULL 可 | 銀行アプリで実行済みにした時刻 |
| `sort_order` | INTEGER | NOT NULL | |

- 振替額が 0円の項目は行を作らない［要件 §5.3-4］。そのため `amount >= 1` とする。
- 表全体の `CHECK` で、`kind = 'extra_repayment'` なら `label` が空文字でない非 NULL、それ以外なら `label` が NULL であることを強制する。
- `debit_return` は「デビット口座 → メイン口座（余剰回収）」、`savings_withdrawal` は「貯金口座 → メイン口座」（赤字の補填、または貯金口座が負担する支出の戻し）である［要件 §5.3-4］。
- 行は精算の完了時に作る。チェック状態は、完了後も履歴画面から更新できる［要件 §5.3-5・§5.6］。
- 次の精算の「前回の外への振替」は、この表のチェック済み（`checked_at` が非 NULL）の `savings`・`extra_repayment`・`savings_withdrawal` の行から求める［要件 §6］。
- `settlement_id` の外部キーは `ON DELETE RESTRICT` とし、インデックス `settlement_transfers_settlement` を張る（本書 §1.7）。

### 5.5 直近の精算の取り消し

要件は、直近の確定済み精算を 1 回だけ取り消せると定めている。条件は、次のサイクルに支出が 1 件もないことである［要件 §5.3-5］。DB では、次の操作を 1 つのバッチ（トランザクション）で、子の行から順に行う。

1. 次のサイクル（空の今のサイクル）に下書きの精算があれば、その `settlement_cost_lines`・`settlement_balances`・`settlement_unreflected_costs`、精算の順に削除する。
2. 次のサイクルの `cycle_budget_boxes` を削除し、次のサイクルを削除する。
3. 直近のサイクルの `closed_at` を NULL に戻す。
4. 直近の精算の `settlement_transfers` の行を削除する。チェック状態も消える［決定 Q4］。
5. 直近の精算の `status` を `draft` に戻し、`next_variable_budget`・計算結果の 11 列・`completed_at` を NULL に戻す。入力列（給料・`balances_change_count` など）と `settlement_cost_lines`・`settlement_balances`・`settlement_unreflected_costs` は残す。

`next_variable_budget` も NULL に戻すのは、再確定のときに最新のマスタから取り直すためである。たとえば予算の枠の直し忘れに気づいて取り消し、マスタを直してから再確定する場合に、古い枠が残らない。写した残高は残すが、再確定の時点で本書 §5.1 の照合をもう一度通す。

空かどうかの確認からバッチの実行までの間に、ショートカットから次のサイクルへ支出が入る可能性がある。その場合も、外部キーが `RESTRICT` なので手順 2 の削除がエラーになり、バッチ全体が取り消される（本書 §1.7）。

取り消せるかの判定（直近か、次のサイクルが空か）は、ドメイン層の純粋関数で行う。

## 6. 通知

### 6.1 `push_subscriptions`（Web Push の購読情報）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK | |
| `endpoint` | TEXT | NOT NULL, UNIQUE | プッシュサービスの送信先 URL［architecture §4.1］ |
| `p256dh` | TEXT | NOT NULL | 購読の公開鍵 |
| `auth` | TEXT | NOT NULL | 購読の認証用シークレット |
| `created_at` | TEXT | NOT NULL | |

- 端末ごとに 1 行になる。iPhone と PC の両方で購読すれば 2 行になる。
- `endpoint` の一意性は、インデックス `push_subscriptions_endpoint_unique` で守る。同じ `endpoint` が登録し直されたら、行を増やさずに `p256dh`・`auth` を置き換える（`created_at` は最初の登録のまま）。
- 送信が恒久的に失敗したら、その行を削除する。恒久的な失敗とは、プッシュサービスが「購読は無効」（404・410）と返した場合と、購読の鍵の形が不正な場合である。削除するのは、`endpoint` と鍵の両方が送信に使った値と一致する行だけである。一時的な失敗では削除しない［domain-design §7.8.2］。
- 通知を出すかどうか（目安日か（本書 §3.1.1）、今のサイクルが精算済みか、完了の翌日か）は、`settings`・`cycles`・`settlements` から計算する。目安日の通知には送信の記録を持たない。振り返りの通知だけは、次の §6.2 の配信記録で、1 つのサイクルにつき購読ごとに 1 回に絞る［仮定 A6］。

### 6.2 `reflection_deliveries`（振り返り通知の配信記録）

| 列 | 型 | 制約 | 意味・根拠 |
| :--- | :--- | :--- | :--- |
| `cycle_id` | INTEGER | PK（`subscription_id` との複合）, FK → `cycles`（`ON DELETE CASCADE`） | 振り返りの対象のサイクル |
| `subscription_id` | INTEGER | PK（`cycle_id` との複合）, FK → `push_subscriptions`（`ON DELETE CASCADE`） | 配信先の購読 |
| `claimed` | INTEGER | NOT NULL, 既定 0 | この購読への送信を確保したか（0／1） |

- サイクルの振り返りを初めて判定したとき、そのとき登録されている購読ごとに 1 行を作り、同じバッチで `cycles.reflection_started` を 1 にする。どちらも `reflection_started = 0` を条件にするので、並行して判定しても行は 1 回しか作られない。あとから登録した購読には、そのサイクルの振り返りを送らない。
- 送る前に、`claimed = 0` を条件にして 1 に更新できた場合だけ送る。一時的に失敗したら 0 に戻し、次の判定で送り直す。
- サイクルか購読が消えると、行も連鎖して消える。
- マイグレーション 0006 は、適用した日（JST）より前に通知日（完了の翌日）を過ぎた完了済みの精算のサイクルを `reflection_started = 1` にする。それらのサイクルには、振り返りをさかのぼって送らない。

## 7. 仮定の一覧

| ID | 仮定 | 崩れたときの影響 |
| :--- | :--- | :--- |
| A1 | マスタの過去時点の値を参照する機能は不要。精算の写しで履歴は足りる | マスタに適用開始日を持たせる改修が要る |
| A3 | 定期支出の区分は `living`／`subscription`／`debt_minimum`／`other` の 4 種で足りる | 区分を足す（`default` なしの `switch` と網羅性の lint で漏れを検出できる［coding-guide §4.4］） |
| A4 | ショートカットは二重送信しうるので、任意の `client_request_id` で重複を弾く。空文字は API の入口で NULL にそろえる | 不要なら列を削る |
| A5 | 請求がないサイクルの `occasional` も 0円の行として残し、次の精算のヒントに使う | 行を作らない方式にしても計算結果は同じ |
| A6 | 振り返りの通知は、1 つのサイクルにつき購読ごとに 1 回に絞る（本書 §6.2）。ただし外部のプッシュサービスと D1 は 1 つのトランザクションにできないので、端末への厳密な 1 回の配達は保証しない。送信を確保したあとに処理が止まると届かず、プッシュサービスが受け付けたあとに応答が失われると 2 回届きうる。目安日の通知は送信の記録を持たない | 厳密に 1 回にしたいなら、送信と記録を結び付ける仕組みが要る |
| A7 | アーカイブしていないカードの数（最大 10 枚）は、DB ではなく API の契約で、送られた一覧について判定する。送らなかったアーカイブ済みのカードは変わらず、同時の更新は版番号で止まるので、一覧の更新で 10 枚を超えることはない | 契約を通らない経路（手作業の SQL など）で 11 枚目を入れても、計算は失敗しない。合計の上限の見積もり［要件 §6］が少し崩れるだけである |

## 8. 決定事項（2026-12-04、利用者の判断）

草案で挙げた未決事項は、すべて次のとおり決まった。

- **Q1 支出の変更回数は、SQLite のトリガーで増やす**
  - 理由：どの経路（Web UI・ショートカット API・将来の一括取り込み）から変更しても、増やし忘れが起きない。
  - 代償：Drizzle はトリガーを生成しないので、マイグレーションに SQL を手で書く。トリガーの動作は、`src/db/` 側のテストで確かめる。
- **Q2 精算目安日は「給料日から N 日後」で決める**
  - 「毎月の何日」で持つのをやめた（要件の改訂は PR #11）。月の日数の問題は給料日にだけ残り、「その月にない日は月末日」とした（本書 §3.1.1）。
- **Q3 ショートカットの既定カテゴリが未設定なら、カテゴリを省略した登録はエラーにする**
  - API は入力不備を返し、登録しない。初期設定の画面で既定カテゴリを必ず選ばせる。
  - 理由：勝手にカテゴリを決めて登録すると、明細出力で誤った分類のまま残るため。
- **Q4 精算を取り消したら、振替のチェック状態は残さない**
  - 理由：取り消し後に金額が変わりうるので、古いチェックが残ると「実行済み」と誤認するおそれがある。要件どおり、振替済みなら手動で調整する旨を確認表示する［要件 §5.3-5］。
- **Q5 ショートカットの既定カテゴリに設定中のカテゴリは、アーカイブできない**
  - 先に既定カテゴリを変えるよう促す。

## 9. ドメイン層との対応（実装時の指針）

- `src/db/` のリポジトリは、DB の行を Zod で検証したうえで、Branded Types を持つドメイン型へ変換して返す。追加返済の比率は `RatioBp` のような型にし、円の金額と混ざらないようにする［architecture §3.2］。
- 計算結果（本書 §5.1 の結果列・§5.4 の振替）、サイクルの枠の額（本書 §4.2）と、取り消しの可否判定は、`src/domain/` の純粋関数が作る。DB 層は計算をしない。
- 定期支出の発生パターンは、ドメイン層で判別共用体（`fixed`／`annual_reserve`／`variable`／`occasional`）として表し、下書き行の初期状態の生成と未確定チェックに使う。
- `status`・`kind`・`rule_kind`・`cost_group`・`sweep_rule`・`place` などの列挙値は、`default` なしの `switch` で分岐し、Biome の `useExhaustiveSwitchCases` で網羅性を検査する［coding-guide §4.4］。
