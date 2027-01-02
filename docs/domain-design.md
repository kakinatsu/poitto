# ぽいっとすいーぷ（poitto） ドメイン設計

作成：2026-12-04（提案）
改訂：2026-12-06（初回セットアップ、発生日の許容範囲、同一給料期間内での再精算確認、D1 での照合方式、および PR #24 の実装に合わせた調整を反映）
改訂：2026-12-07（PR #28 の API 契約の細部、失敗応答の形、および上限超過の状態コードの分け方を反映）
改訂：2026-12-08（PR #42 の定期支出マスタ・設定 API における同時更新・反映時期・既定カテゴリの保護・失敗応答、および段階 3 のカテゴリ更新 API の失敗応答を反映）
改訂：2026-12-09（PR #45 の精算下書き・ステップ 1〜4 API における作成・再開・マスタ反映・再開位置・ステップ保存の整合性保護・失敗応答、およびドメイン計算の追加分を反映）
改訂：2026-12-09（PR #47 のショートカット支出登録に合わせて、resolveShortcutExpense の契約、重複送信・認証分岐の動作、既定カテゴリの反映状態、および CategoryNotFound の HTTP 対応を反映）
改訂：2026-12-10（PR #58・#59・#60 の明細出力、支出・途中補充の一覧・修正・削除、精算の確定・直近の取り消しにおける動作・失敗応答を反映）
改訂：2026-12-11（精算の履歴と振替チェックの動作・失敗応答を反映）
改訂：2026-12-11（Web Push の購読と精算リマインダーの動作を反映）
改訂：2026-12-11（振り返り通知を精算ごとに 1 回にし、恒久的な送信失敗で購読を削除する動作を反映）
改訂：2026-12-13（正味残高で精算し、予算を枠で分ける要件に合わせて、型・計算関数・API を改めた）
改訂：2026-12-18（精算の下書きの `preview` に、今日が引き落とし日に当たる定期支出の一覧を加えた）
改訂：2026-12-23（ダッシュボードの平日型の貯めた分・超過と、期間型の 1日の目安に合わせて型・性質・API 応答を更新）
改訂：2026-12-28（精算で「まだ引かれていない定期支出」を選べるようにした変更に合わせて、計算関数・型・API を更新）
改訂：2026-12-29（支出の「貯金から出す」の印と、精算での貯金口座との差し引き・相殺に合わせて、型・計算関数・性質・API を更新）
改訂：2026-12-29（明細出力の合計を末尾の「合計」にまとめ、「使った額の全部」を出す形に合わせて §4.5・§7.1・§7.6 を更新）
改訂：2026-12-30（「1か月の計画」の計算関数・ユースケース・API と一括保存の同時更新を反映）
改訂：2026-12-30（まとめ払い積立の型・引き落とし月判定・積立残高・API・当日確認の仕様を反映）
改訂：2027-01-02（ホームの今週の枠の増減と、完了した精算の予算の余りを反映）

本書は、[コード構成・コーディング規約](coding-guide.md) の層ごとに、型・計算関数・ユースケース・API の形を決める。業務要件と計算式の正本は [要件定義書](requirements.md)、テーブル定義の正本は [DBスキーマ](schema.md) である。計算式は転記せず、節番号で参照する。

本書のコードは設計を示すためのイメージである。ただし §3.5 の `#` フィールドによって、構造が同じオブジェクトを代入できなくなることは、作業用の別フォルダで実際に書いて確かめた（リポジトリには入れていない）。§3.5 の `computeSettlement` が要件 §6 の例1〜例4 を通ることは、まだコードで確かめていない。

## 1. 設計の原則

本書の設計は、次の 4 つの原則に従う。

### 1.1 不正な状態は、型で作れなくする
「精算が完了しているのに総スイープ額が無い」「比率モードなのに比率が無い」といった状態は、DB では `CHECK` 制約で防ぐ［schema §3.1・§5.1］。コードでも同じ状態を、型で表せなくする。たとえば配分ルールは、`kind` によって持つフィールドが変わる判別共用体にする（§3.4）。比率モードの値には、必ず比率がある。

### 1.2 計算は失敗しない関数にし、失敗は入力と検証に集める
総スイープ額の計算そのものは、入力が揃っていれば失敗しない。そこで、精算は次の 2 段に分ける。

1. **検証**：下書き（未入力を含む）を受け取り、入力が揃っているか、古くなっていないかを調べる。失敗しうるので `Result` を返す。
2. **計算**：揃った入力（`ReadySettlement`）だけを受け取り、結果を返す。失敗しないので `Result` を返さない。

こうすると、計算の関数は「すべての入力に対して答えを返す」ことになり、性質ベースのテストで網羅的に確かめやすい。失敗の扱いは検証の 1 か所に集まる。

「失敗しない」は、円の値の範囲でも成り立たせる。円の足し算は、一般には結果が安全な整数を超えうる（`Yen.add` は `Result` を返す。coding-guide §4.1）。そこで、計算に渡す値はすべて、絶対値が合計の上限（1兆円）以下の円にする［要件 §6 合計の上限］。入力の値（1億円以下）と 1 サイクルの合計は `BoundedYen`、符号のある前回の正味残高と前回の外への振替は `SignedBoundedYen` である。合計が上限を超える入力は、入力の時点か確定時の検証（§3.5）で拒む。計算は、これらの値と、それから作った中間値を足し引きする `Yen.linear` だけで書く。どの計算値も入力を高々数十個足し引きしたものなので［要件 §6 合計の上限］、結果は ±数十兆円に収まり、失敗しない。`Yen.linear` が一度に受け取る項の数は、この見積もりが崩れない範囲で実装が決める。ダッシュボード（§3.6）も同じである。

### 1.3 0 円の振替は、型で作れなくする
要件は、0 円の振替をチェックリストから省くと定めている［要件 §5.3-4］。振替の金額を `PositiveYen`（1 以上の円）にすると、0 円の振替を作るコードは型エラーになる。省き忘れが起きない。

### 1.4 状態は判別共用体で表し、遷移は関数にする
サイクルの「開いている／閉じている」、定期支出の行の「確定／未確定」は、`boolean` や `null` 許容の列ではなく、別の型にする。閉じたサイクルに支出を追加する関数は、開いたサイクルの型しか受け取らない。

## 2. 値の型

値の型（`Yen`・`NonNegativeYen`・`PositiveYen`・`RatioBp`・`PlainDate`・`Instant`・各 ID）は、[コード構成・コーディング規約](coding-guide.md) §4.1 のとおりとする。本書では次を追加で決める。

- **入力の上限**：`NonNegativeYen` と `PositiveYen` を外部の入力から作る関数（`Yen.input`）は、1億円を超える値を拒む［要件 §6 金額の制約］。計算の途中で作る `Yen`（符号付き）には上限を課さない。
- **合計の上限**：`BoundedYen` は、合計の上限（1兆円）以下の 0 以上の円である［要件 §6 合計の上限］。`Yen.input` の結果と、1 サイクルの合計（`Yen.addBounded`・`sumBounded` で作る。上限を超えると `AboveTotalLimit`）がこれに当たる。精算・ダッシュボードの入力は、符号のある 2 つを除いて、すべてこの型にする（§1.2）。
- **符号のある上限つきの円**：`SignedBoundedYen` は、絶対値が 1兆円以下の符号付きの円である。前回の正味残高（`cycles.opening_net_balance`）と前回の外への振替に使う。どちらも写した残高や振替の行から作るので、通常は 1兆円に遠く届かない。`db` が D1 の値から作るときに範囲の外なら、データの食い違いとして `InternalError` にする。
- **日付・時刻の範囲**：`PlainDate` は 1900-01-01（月曜日）〜9999-12-31、`PlainMonth` は 1900 年 1 月〜9999 年 12 月、`Instant` は JST でその範囲に入る時刻だけを表す。作る関数（`of`・`addDays`・前後の月など）は、範囲の外なら `OutOfRange` で失敗する。年月日の取り出しや ISO 形式の文字列が、どの値でも正しく動くようにするためである。下限を月曜日にしたので、週の始まりは範囲の外に出ない。`addDays` は整数の日数だけを受け取る。`PlainMonth` の年は検証済みの `Year`（1900〜9999 の整数）なので、スプレッドで年だけを書き換えて範囲の外の月を作ることはできない。
- **`PlainMonth`**：年と月の組（例：2026 年 12 月）。給料月とまとめ払い積立の引き落とし月の判定に使う。
- **`Month`**：1〜12 の整数。まとめ払い積立の引き落とし月に使う。
- **`IntervalMonths`**：2〜60 の整数。まとめ払い積立の支払い間隔（N か月ごと）に使う（`src/domain/calendar/month.ts`）。`IntervalMonths.dividesYear` で 12 の約数（2・3・4・6・12）かを判定する。
- **`DayOfMonth`**：1〜31 の整数。給料日と引き落とし日に使う。
- **`OffsetDays`**：0〜27 の整数。給料日から精算目安日までの日数 N に使う［要件 §5.4］。
- **`NonEmptyText`**：前後の空白を除いて 1 文字以上の文字列。カテゴリ名・予算の枠の名前・カード名・返済先の名称などに使う［schema §1.7］。置き場所は `src/domain/non-empty-text.ts` とする。

## 3. ドメインモデル

### 3.1 サイクルと予算の枠

```ts
type OpenCycle = {
  readonly status: "open";
  readonly id: CycleId;
  readonly startedAt: Instant;
  readonly openingNetBalance: SignedBoundedYen;    // 前回の正味残高［schema §4.1］
  readonly boxes: readonly CycleBudgetBox[];       // このサイクルの予算の枠［schema §4.2］
  readonly expenseChangeCount: number;             // 支出の変更回数［schema §4.4］
};

type ClosedCycle = Omit<OpenCycle, "status"> & {
  readonly status: "closed";
  readonly closedAt: Instant;
};

type Cycle = OpenCycle | ClosedCycle;

// サイクルの開始時に決まる枠の額。型ごとに持つ値が違う
type CycleBudgetBox =
  | { readonly kind: "weekday"; readonly budgetBoxId: BudgetBoxId; readonly dailyAmount: BoundedYen; readonly cycleAmount: BoundedYen }
  | { readonly kind: "period";  readonly budgetBoxId: BudgetBoxId; readonly cycleAmount: BoundedYen };
```

- 支出の追加・修正・削除を行う関数は、`OpenCycle` だけを受け取る［要件 §5.2］。閉じたサイクルの行を編集する経路は、型の上で存在しない。
- DB の `cycles.closed_at` が NULL かどうかで、`db` がどちらの型を作るかを決める。
- `settlement` と `budget` の双方から参照するため、`src/domain/cycle/cycle.ts` に配置する。
- サイクルの変動費の枠は、`boxes` の `cycleAmount` の合計である［要件 §6］。

マスタの予算の枠も、型ごとに持つ値が違う［schema §3.2］。

```ts
type BudgetBox =
  | { readonly kind: "weekday"; readonly id: BudgetBoxId; readonly name: NonEmptyText; readonly dailyAmount: BoundedYen }
  | { readonly kind: "period";  readonly id: BudgetBoxId; readonly name: NonEmptyText; readonly cycleAmount: BoundedYen };

// 要件 §6：サイクルの開始日と目安日から、サイクルの枠の額を決める
// weekday → dailyAmount × weekdaysBetween(start, target の前日)
// period  → cycleAmount
// cycleAmount が合計の上限（1兆円）を超えれば AboveTotalLimit
function cycleBudgetBox(box: BudgetBox, start: PlainDate, target: PlainDate): Result<CycleBudgetBox, { readonly type: "AboveTotalLimit" }>;

// 要件 §6：サイクルの変動費の枠（boxes の cycleAmount の合計）。合計の上限（1兆円）を超えれば AboveTotalLimit
function variableBudget(boxes: readonly CycleBudgetBox[]): Result<BoundedYen, { readonly type: "AboveTotalLimit" }>;
```

- 精算の確定では、次のサイクルの開始日（精算日）と、その目安日を渡して、次のサイクルの枠を作る。`settlements.next_variable_budget` は、その `cycleAmount` の合計である［schema §4.2・§5.1］。
- 初回サイクルの `period` の枠だけは、`cycleBudgetBox` を使わず、セットアップで入力した額にする［要件 §5.9］。
- 枠の数と平日数は型で抑えられないので、平日型のサイクルの額と枠の合計は、合計の上限（1兆円）を超えたら失敗を返す。精算の確定では、次のサイクルの枠の合計が上限を超えると `VariableBudgetOutOfRange` で拒む（§3.5）。

### 3.2 支出

```ts
type Expense = {
  readonly id: ExpenseId;
  readonly cycleId: CycleId;
  readonly occurredOn: PlainDate;
  readonly spent: SpentAmount;
  readonly categoryId: CategoryId;
  readonly memo: NonEmptyText | null;
  readonly fromSavings: boolean;
};

// 支出額とポイントの組。合計が 1 円以上であることを、作る関数で保証する［要件 §5.2］
type SpentAmount = {
  readonly amount: BoundedYen;        // 支出額。ポイントの分を差し引いた額（0 も許す）
  readonly pointsUsed: BoundedYen;    // 使ったポイント
};
function spentAmount(amount: BoundedYen, pointsUsed: BoundedYen): Result<SpentAmount, { readonly type: "NothingSpent" }>;
```

- 元の金額は `amount + pointsUsed` で求まるので、値として持たない［schema §4.3］。
- 予算の枠・合計の上限・記録漏れの計算に使うのは、`amount` だけである。ポイントはどこからもお金が出ないためである［要件 §5.2・§6］。
- `fromSavings` は、貯金口座が負担する支出（「貯金から出す」の印）かどうかを表す（既定は `false`）。`fromSavings: true` の支出は予算の枠の集計から除くが、合計の上限（1 サイクル・1 暦週で 1兆円）の判定と、精算の `expenseTotal` には含める［要件 §4 用語・§5.1・§6］。
- 支払い方法は持たない。どの方法で払っても、同じ形で記録する［要件 §4 設計原則］。`fromSavings` が表すのは負担する側であり、支払い方法の区別ではない。

発生日は現サイクルの開始日（JST）から当日までに限定し［要件 §5.2］、支出の追加・修正時にドメイン関数で検証する。

```ts
// 要件 §5.2
function checkOccurredOn(date: PlainDate, cycleStart: PlainDate, today: PlainDate): Result<PlainDate, OccurredOnError>;

type OccurredOnError = { readonly type: "OccurredOnOutOfRange"; readonly earliest: PlainDate; readonly latest: PlainDate };
```

ショートカット経由の登録では、省略されたカテゴリの補完と合計上限の検証をドメイン関数 `resolveShortcutExpense` で行う。発生日は常に登録日（JST の今日）、ポイントは 0、`fromSavings` は常に `false` とする［要件 §5.2］。カテゴリは ID ではなくカテゴリ名で指定する。ショートカットの設定が読みやすく、事前に ID を調べる手間を省けるためである。検索時は前後の空白を取り除いたうえで、完全一致するカテゴリだけを対象とする（`categories.name` は UNIQUE［schema §3.3］）。

アーカイブ済みカテゴリの拒否と、1 サイクル・暦週の合計上限（1兆円）の検証は、Web からの支出登録と同じ `newExpense` を共有する。成功時は登録する支出と解決後のカテゴリ名を返す。

```ts
// 要件 §5.2、schema §8 Q3
type ShortcutExpenseInput = {
  readonly amount: PositiveBoundedYen;
  readonly category: NonEmptyText | null;
  readonly memo: NonEmptyText | null;
};

type ShortcutSettings = {
  readonly shortcutDefaultCategoryId: CategoryId | null;
};

function resolveShortcutExpense(
  input: ShortcutExpenseInput,
  settings: ShortcutSettings,
  categories: readonly Category[],
  cycle: OpenCycle,
  today: PlainDate,
  totals: ExpenseTotals,
): Result<{ readonly expense: NewExpense; readonly categoryName: NonEmptyText }, ShortcutError>;

type ShortcutError =
  | { readonly type: "DefaultCategoryNotSet" }      // 既定カテゴリが未設定で、カテゴリも省略された
  | { readonly type: "CategoryNotFound" }           // 指定された名前のカテゴリが存在しない
  | RecordExpenseError;                             // CategoryArchived / AboveTotalLimit（cycle_expenses・week_expenses）
```

`CategoryNotFound` はドメイン内の失敗名であり、HTTP 応答では `404 NotFound`（`resource: "category"`）へ変換する（§8）。`DefaultCategoryNotSet`・`CategoryArchived`・`AboveTotalLimit` はいずれも `422` になる。

### 3.3 定期支出と、精算の定期支出の行

マスタの定期支出は、発生パターンごとに持つ値が違う［要件 §4 用語、schema §3.4］。どのパターンも引き落とし日を持つ。

```ts
type RecurringCost =
  | { readonly kind: "fixed";          readonly id: RecurringCostId; readonly name: NonEmptyText; readonly costGroup: CostGroup; readonly chargeDay: DayOfMonth; readonly amount: BoundedYen }
  | { readonly kind: "annual_reserve"; readonly id: RecurringCostId; readonly name: NonEmptyText; readonly costGroup: CostGroup; readonly chargeDay: DayOfMonth; readonly chargeAmount: PositiveBoundedYen; readonly schedule: ReserveSchedule }
  | { readonly kind: "variable";       readonly id: RecurringCostId; readonly name: NonEmptyText; readonly costGroup: CostGroup; readonly chargeDay: DayOfMonth; readonly referenceAmount: BoundedYen | null }
  | { readonly kind: "occasional";     readonly id: RecurringCostId; readonly name: NonEmptyText; readonly costGroup: CostGroup; readonly chargeDay: DayOfMonth; readonly referenceAmount: BoundedYen | null };

type CostGroup = "living" | "subscription" | "debt_minimum" | "other";

// 引き落とし間隔と基準の年月（src/domain/recurring-cost/reserve-schedule.ts）
// 12 の約数（2・3・4・6・12）は renewalYear を null にそろえ、約数でなければ必須にする
class ReserveSchedule {
  readonly intervalMonths: IntervalMonths;
  readonly renewalMonth: Month;
  readonly renewalYear: Year | null;
  static of(fields: ReserveScheduleFields): Result<ReserveSchedule, { readonly type: "RenewalYearRequired" }>;
}
```

- `kind` の値 `"annual_reserve"` はまとめ払い積立（年払いは `intervalMonths = 12`）を表す。間隔・基準月・基準年は `ReserveSchedule` にまとめ、`private` コンストラクターと `#validated` フィールドにより `ReserveSchedule.of` の検証を通った組だけを作れるようにする。12 の約数（2・3・4・6・12）のときは年付き入力も受け入れて `renewalYear` を `null` にそろえ、約数でないときに `renewalYear` が `null` なら `RenewalYearRequired` で拒む。
- `planRecurringCostUpdate` の合計上限判定（`AboveTotalLimit`、`scope: "master"`）も、`annual_reserve` の額として `ceil(1 回の額 ÷ N)` を足す。
- `variable` と `occasional` の `referenceAmount` はマスタ上の任意の目安額であり、精算の自動確定額や合計上限（`AboveTotalLimit` の `master`）には含めない［schema §3.4、要件 §6 合計の上限］。

精算の下書き行は「確定」と「未確定」を別の型として表す。未確定になり得るのは、`variable` の行だけである［schema §5.2］。

```ts
// 行が写す定期支出の値［schema §5.2］。引き落としの判定に使う値も写す
type RecurringCostRef =
  | { readonly id: RecurringCostId; readonly kind: "fixed" | "variable" | "occasional"; readonly costGroup: CostGroup; readonly chargeDay: DayOfMonth }
  | { readonly id: RecurringCostId; readonly kind: "annual_reserve"; readonly costGroup: CostGroup; readonly chargeDay: DayOfMonth; readonly chargeAmount: PositiveBoundedYen; readonly schedule: ReserveSchedule };

type CostLine =
  | { readonly state: "confirmed";   readonly source: RecurringCostRef | "adhoc"; readonly name: NonEmptyText; readonly amount: BoundedYen; readonly edited: boolean }
  | { readonly state: "unconfirmed"; readonly source: RecurringCostRef & { readonly kind: "variable" }; readonly name: NonEmptyText };
```

- `edited` は、利用者が手動で金額を上書き・入力したかどうかを示すフラグであり、下書き再開時にマスタ変更を反映するかの判定に用いる（後述の `refreshCostLines`）。
- 完了した精算の行は、すべて確定している。履歴では `Extract<CostLine, { state: "confirmed" }>` を `ConfirmedCostLine` と名付けて使う。

下書きを作るときの各行の初期状態［schema §5.2］は、1 つの関数で作る。

```ts
// 要件 §5.3-2
function initialCostLine(cost: RecurringCost): CostLine;
// fixed → confirmed（既定額）
// annual_reserve → confirmed（ceil(1 回の額 ÷ N)）
// variable → unconfirmed
// occasional → confirmed（0 円）

function initialCostLines(costs: readonly RecurringCost[]): readonly CostLine[];

// 要件 §5.3：下書き再開時に、マスタにおける定期支出の変更を反映する
// - 未確定の行と edited が false のマスタ由来行：最新のマスタ値で再生成する（アーカイブ済みの項目は除外）
// - マスタにあって下書きにない使用中の定期支出：initialCostLine で末尾に追加する
// - confirmed かつ edited が true の行（アーカイブ済みを含む）・adhoc：そのまま維持する
function refreshCostLines(lines: readonly CostLine[], costs: readonly RecurringCost[]): readonly CostLine[];
```

確認ダイアログとヒントも、ドメインの関数で判定する。画面と API は、この結果を表示し、確認を受け取るだけにする。

```ts
// 要件 §5.3-2：0 円、または前回実績の 50% 未満なら確認を求める。前回実績が無ければ求めない
function lowVariableWarnings(lines: readonly CostLine[], previous: PreviousActuals): readonly LowVariableWarning[];

// 要件 §5.3-2：前回 0 円だった不定期の項目に「今月請求の可能性あり」を出す
function occasionalHints(costs: readonly RecurringCost[], previous: PreviousActuals): readonly RecurringCostId[];

// 要件 §5.3-2：給料月が引き落とし月に当たるまとめ払い積立の項目を返す
function renewalReminders(costs: readonly RecurringCost[], payMonth: PlainMonth): readonly RecurringCostId[];
```

`PreviousActuals` は `ReadonlyMap<RecurringCostId, NonNegativeYen>` として定義し、直前の完了済み精算における定期支出ごとの実績額を保持する。初回精算時は空の Map を渡す。

「50% 未満」は、`amount × 2 < previous` と整数で比べる。`amount < previous × 0.5` と書くと、小数の比較になるためである。

#### 引き落としの判定

まとめ払い積立の引き落とし月・直前引き落とし日・次回引き落とし日の判定は、`src/domain/recurring-cost/reserve-schedule.ts` の `isChargeMonth`・`lastChargeOnOrBefore`・`nextChargeOnOrAfter` にまとめる。`chargedCostTotal`・`recentCharges`・`unreflectedCostTotal`・`annualReserveBalance`・`renewalReminders`・`chargesToday`・`renderRecurringCosts`・定期支出 API の応答は、すべてこれらの関数を使う。

精算の計算は、行の引き落とし日から、次の 4 つの額と「まだ反映されていないかを選ばせる一覧」を求める［要件 §5.3-3・§6］。どれも、行に写した値（`RecurringCostRef`）だけを使い、今のマスタは見ない。

```ts
// 要件 §6：期間中に引き落とされた定期支出
// period は「前回の精算日の翌日〜今回の精算日」（初回はセットアップの日の翌日から）
// - fixed・variable・occasional：期間中に来た引き落とし日の回数 × 行の金額
// - annual_reserve：期間中に引き落とし月の引き落とし日が来た回数 × 1 回の額
// - adhoc：行の金額（期間中に支払い済みとみなす）
function chargedCostTotal(lines: readonly ConfirmedCostLine[], period: DateRange): Result<BoundedYen, { readonly type: "AboveTotalLimit" }>;

// 引き落とし日を過ぎたばかりで、写した残高にまだ反映されていないことがある定期支出
type RecentCharge = {
  readonly recurringCostId: RecurringCostId;
  readonly name: NonEmptyText;
  readonly chargedOn: PlainDate;         // 期間中で最後の引き落とし日
  readonly amount: BoundedYen | null;    // 1 回の引き落としの額。毎月変動の金額が未確定なら null
  readonly unreflected: boolean;         // 利用者が「まだ反映されていない」と選んだか
};

// 要件 §5.3-3：写した残高に反映されているかを選ばせる定期支出の一覧
// 期間中に引き落とし日が来た定期支出のうち、最後の引き落とし日が today の 7 日前以降（today - chargedOn <= 7）のもの。
// すでに unreflected に含まれる項目は 7 日を過ぎても外さない。0 円の行と adhoc は除く
function recentCharges(
  lines: readonly CostLine[],
  period: DateRange,
  today: PlainDate,
  unreflected: readonly RecurringCostId[],
): readonly RecentCharge[];

// 要件 §6：引き落とし済みと数えたのに、写した残高にはまだ反映されていない額
// unreflected に含まれ、期間中に引き落とし日が来ている定期支出の最後の 1 回分（まとめ払い積立は 1 回の額）を足す。adhoc は含めない
function unreflectedCostTotal(
  lines: readonly ConfirmedCostLine[],
  period: DateRange,
  unreflected: readonly RecurringCostId[],
): Result<BoundedYen, { readonly type: "AboveTotalLimit" }>;

// 要件 §6：まだ引き落とされていない今月の定期支出
// 引き落とし日が「今回の精算日の翌日〜次の給料日の前日」に来る行の金額の合計。annual_reserve と adhoc は含めない
function pendingCostTotal(lines: readonly ConfirmedCostLine[], pending: DateRange): Result<BoundedYen, { readonly type: "AboveTotalLimit" }>;

// 要件 §6：まとめ払いの積立残高
// 項目ごとに、前回の引き落とし月の引き落とし日より後の精算（今回を含む）で差し引いた月割り積立額を足す
function annualReserveBalance(lines: readonly ConfirmedCostLine[], history: ReserveHistory, settledOn: PlainDate): Result<BoundedYen, { readonly type: "AboveTotalLimit" }>;

// 開始日と終了日を両端に含む日付の範囲。開始日が終了日より後なら空
type DateRange = { readonly from: PlainDate; readonly to: PlainDate };

// 過去の完了済み精算で、まとめ払い積立の項目ごとに差し引いた額と、その精算日
type ReserveHistory = ReadonlyMap<RecurringCostId, readonly { readonly settledOn: PlainDate; readonly amount: NonNegativeYen }[]>;
```

- 月の引き落とし日は、`dayIn(月, chargeDay)` で求める。その月にない日は月末日とする［要件 §4 用語］。
- `annualReserveBalance` は `lastChargeOnOrBefore(schedule, chargeDay, settledOn)` で前回の引き落とし日を直接求める。最大間隔 N＝60（5 年）を含め、前回の引き落とし日より後の精算だけを積立残高に数える（暦の下限より前にしか引き落とし日がない場合は `null` となり、すべての精算を数える）。
- 期間が長いと、同じ項目の引き落とし日が 2 回以上来ることがある。`chargedCostTotal` は回数分を数えるが、`unreflectedCostTotal` が未反映とみなすのは最後の 1 回分だけである［要件 §6］。
- `recentCharges` の 7 日という範囲は、年末年始などの休みで引き落としが後ろへずれる日数（6 日ほど）と、銀行アプリの反映の遅れを見込んで定めている。すでにオンにした項目を 7 日経過後も出し続けるのは、下書きを何日か置いても、写した残高が選んだときのままだからである。
- 4 つの額は、どれも合計の上限（1兆円）を超えたら `AboveTotalLimit` を返す。精算の期間の長さ・積立の履歴の件数・行の数は型で抑えられず、合計は 1兆円を超えうるからである［要件 §6 合計の上限］。
- 4 つの額は、確定時の検証（§3.5）で求める。どれかが上限を超えたら、`CostTotalOutOfRange` で拒む。`computeSettlement` は求めた額を受け取るだけなので、失敗しないままである（§1.2）。

### 3.4 配分ルール

```ts
type SweepRule =
  | { readonly kind: "savings_only" }
  | { readonly kind: "fixed"; readonly label: NonEmptyText; readonly amount: PositiveYen }
  | { readonly kind: "ratio"; readonly label: NonEmptyText; readonly ratio: RatioBp };
```

schema §3.1 の表全体の `CHECK`（`sweep_rule` に応じた列の組み合わせ）と、同じ制約を型で表している。

### 3.5 精算

精算は、下書き → 揃った入力 → 結果 → 完了、の順に型が変わる。

```mermaid
flowchart LR
  draft["SettlementDraft<br/>（未入力を含む）"] -- "ReadySettlement.validateForCompletion<br/>Result を返す" --> ready["ReadySettlement<br/>（入力がすべて揃った）"]
  ready -- "computeSettlement<br/>失敗しない" --> result["SettlementResult"]
  result -- "usecase が保存" --> completed["CompletedSettlement"]
  completed -- "planUndo<br/>Result を返す" --> draft
```

#### 下書き

```ts
type SettlementDraft = {
  readonly cycleId: CycleId;
  readonly currentStep: WizardStep;                 // 1〜5
  readonly salary: BoundedYen | null;               // ステップ 1
  readonly extraIncome: BoundedYen;
  readonly costLines: readonly CostLine[];          // ステップ 2
  readonly balances: BalancesEntry | null;          // ステップ 3
};

// ステップ 3 で写した残高、その時点の支出の変更回数、および未反映と選んだ定期支出［schema §4.4・§5.3・§5.3.1］
type BalancesEntry = {
  readonly balances: Balances;
  readonly atChangeCount: number;
  readonly unreflectedCosts: readonly RecurringCostId[];
};

type Balances = {
  readonly main: BoundedYen;
  readonly debit: BoundedYen;
  readonly suica: BoundedYen;
  readonly paypay: BoundedYen;
  readonly cash: BoundedYen;
  readonly cards: readonly { readonly cardId: CardId; readonly name: NonEmptyText; readonly unpaid: BoundedYen }[];
};
```

- `BalancesEntry` は、残高・変更回数・未反映の選択の組で 1 つの型にする。schema §5.1・§5.3・§5.3.1 の `balances_change_count`・`settlement_balances`・`settlement_unreflected_costs` が、ステップ 3 の保存でそろって扱われることを型で表すためである。
- ステップ 4（見込みの確認）とステップ 5（確定）には、保存する入力がない。

#### 検証

```ts
// ReadySettlement の static メソッドとして定義する（後述）
function validateForCompletion(
  draft: SettlementDraft,
  context: CompletionContext,
  acknowledged: Acknowledged,
): Result<ReadySettlement, readonly CompletionError[]>;

type CompletionContext = {
  readonly cycle: OpenCycle;
  readonly current: {
    readonly cycleId: CycleId;
    readonly expenseTotal: CycleTotal;          // 今のサイクルの支出合計（印を付けた支出を含む）
    readonly fromSavingsTotal: CycleTotal;      // 今のサイクルの、印を付けた支出の支出額の合計
  };
  readonly activeCards: readonly CardId[];          // 残高を写すべきカード（アーカイブしていないもの）
  readonly previousOutflow: SignedBoundedYen;       // 前回の外への振替［schema §5.4］。初回は 0
  readonly previous: PreviousActuals;               // 低い変動費の確認（§3.3）に使う
  readonly reserveHistory: ReserveHistory;          // まとめ払いの積立残高（§3.3）に使う
  readonly dates: {
    readonly lastSettledOn: PlainDate;              // 前回の精算日。初回はセットアップの日
    readonly today: PlainDate;
    readonly payday: DayOfMonth;
  };
  readonly next: { readonly boxes: readonly CycleBudgetBox[]; readonly rule: SweepRule };
};

type Acknowledged = {
  readonly lowVariable: boolean;
  readonly samePayPeriod: boolean;
  readonly unrecorded: boolean;
};

type CompletionError =
  | { readonly type: "CycleMismatch" }                                    // 下書き・合計が cycle のものでない。これだけを返す
  | { readonly type: "SalaryMissing" }
  | { readonly type: "CostLineUnconfirmed"; readonly name: NonEmptyText }
  | { readonly type: "CostTotalOutOfRange" }                              // 確定した行の合計、または期間中・未反映・未引き落とし・まとめ払いの積立残高の額（§3.3）が合計の上限（1兆円）を超える
  | { readonly type: "VariableBudgetOutOfRange" }                         // 次のサイクルの枠の合計が合計の上限（1兆円）を超える（§3.1）
  | { readonly type: "BalancesMissing" }
  | { readonly type: "BalancesStale" }                                    // 支出の変更回数が一致しない［schema §4.4］
  | { readonly type: "BalancesCardsChanged" }                             // 写したカードと、今のカードの組が一致しない
  | { readonly type: "LowVariableNotAcknowledged"; readonly warnings: readonly LowVariableWarning[] }
  | { readonly type: "SamePayPeriodNotAcknowledged" }                     // サイクル開始日より後、当日までに給料日がなく、未確認
  | { readonly type: "UnrecordedNotAcknowledged"; readonly unrecordedAmount: Yen }; // 記録漏れがマイナスか 5,000 円以上で、未確認
```

- 「給料日を迎えていない」ことは、`samePayPeriod(サイクルの開始日, today, payday)`（`nextPaydayAfter(サイクルの開始日, payday)` が `today` より後、または暦の上限で次の給料日が範囲外であること）で判定する［要件 §5.3］。開始日当日は数えず、次の給料日当日は「迎えた」とみなす。
- 記録漏れの確認は、記録漏れを計算できるとき、つまりほかの入力がすべて揃ったときだけ判定する。判定には `needsUnrecordedConfirmation(unrecordedAmount)`（マイナスか 5,000 円以上なら `true`）を使う［要件 §5.3-4］。
- 下書き API では、確認ダイアログ 3 点を同意済みとみなして `preview` を計算する。確定時には、要求の `acknowledged` で明示の同意を求める（§7.5）。
- 失敗は最初の 1 つで止めず、すべてを配列で返す。画面が「足りない入力」をまとめて示せるようにするためである。
- 失敗の種類ごとに、ウィザードのどのステップへ戻すかが決まる（§8）。

#### 揃った入力と、計算

```ts
class ReadySettlement {
  readonly salary: BoundedYen;
  readonly extraIncome: BoundedYen;
  readonly costLines: readonly ConfirmedCostLine[];
  readonly costTotal: BoundedYen;                    // 確定した行の合計
  readonly expenseTotal: CycleTotal;                 // 当サイクルの支出合計（印を付けた支出を含む）
  readonly fromSavingsTotal: CycleTotal;             // 当サイクルの、印を付けた支出の支出額の合計
  readonly openingNetBalance: SignedBoundedYen;      // 前回の正味残高
  readonly previousOutflow: SignedBoundedYen;
  readonly balances: Balances;
  readonly unreflectedCosts: readonly RecurringCostId[]; // 未反映と選んだ定期支出
  readonly currentVariableBudget: BoundedYen;        // 当サイクルの枠の合計
  readonly nextVariableBudget: BoundedYen;           // 次のサイクルの枠の合計
  readonly chargedCostTotal: BoundedYen;             // 前回の精算日の翌日〜今日に引き落とされた定期支出
  readonly pendingCostTotal: BoundedYen;             // 今日の翌日〜次の給料日の前日に引き落とされる定期支出
  readonly annualReserveBalance: BoundedYen;         // まとめ払いの積立残高
  readonly unreflectedCostTotal: BoundedYen;         // 引き落とし済みと数えたうち、写した残高にまだ反映されていない額
  readonly settledOn: PlainDate;
  readonly rule: SweepRule;
  readonly #validated = true;   // 後述。構造が同じオブジェクトを代入できなくする

  private constructor(/* 上のフィールドすべて */) { /* ... */ }

  static validateForCompletion(/* 上の検証の引数 */): Result<ReadySettlement, readonly CompletionError[]> { /* ... */ }
}

function computeSettlement(input: ReadySettlement): SettlementResult;   // 要件 §6 月次精算。失敗しない（§1.2）

type SettlementResult = {
  readonly netBalance: Yen;               // 正味残高（写した残高から未反映の定期支出を引いた額）
  readonly unreflectedCostTotal: Yen;     // 引き落とし済みと数えたうち、写した残高にまだ反映されていない額
  readonly chargedCostTotal: Yen;         // 期間中に引き落とされた定期支出
  readonly previousOutflow: Yen;          // 前回の外への振替
  readonly expectedNetBalance: Yen;       // 見込みの正味残高
  readonly unrecordedAmount: Yen;         // 記録漏れ
  readonly fromSavingsTotal: CycleTotal;  // 当サイクルの、印を付けた支出の支出額の合計
  readonly flowSweep: Yen;                // 出入りから出したスイープ額
  readonly mainRequired: Yen;             // メイン口座に必要な額
  readonly totalSweep: Yen;               // 総スイープ額
  readonly debitRefill: Yen;              // デビットに移す額
  readonly mainRemaining: Yen;            // 振替のあとメイン口座に残る額
  readonly sweepReduction: Yen;           // メイン口座に必要な額のために減らした額（flowSweep − totalSweep）
  readonly savingsNet: Yen;               // 貯金口座との差し引き（配分の貯金額 − 貯金から出した額。赤字時は −不足額 − 貯金から出した額）
  readonly allocation: Allocation;
  readonly transfers: readonly Transfer[];
};

// 完了した精算の保存列から、DB に保存しない 4 つの表示項目を求め直す
function restoreDerivedTotals(saved: {
  readonly balances: Balances;
  readonly netBalance: Yen;
  readonly flowSweep: Yen;
  readonly debitRefill: Yen;
  readonly totalSweep: Yen;
  readonly fromSavingsTotal: BoundedYen;
  readonly allocation: Allocation;
}): Result<
  {
    readonly unreflectedCostTotal: Yen;
    readonly mainRemaining: Yen;
    readonly sweepReduction: Yen;
    readonly savingsNet: Yen;
  },
  YenError
>;
```

`computeSettlement` の各値は、要件 §6 の式をそのまま書く。次の 3 点だけ補足する。

- `totalSweep = min(flowSweep, balances.main + fromSavingsTotal − debitRefill − mainRequired)` である。`sweepReduction` は `flowSweep − totalSweep` で、0 より大きいとき、画面は「メイン口座に必要な額を確保するために減らした額」として表示する［要件 §5.3-4］。画面で引き算をしないよう、結果に入れる。
- `savingsNet` は、余剰のとき `Yen.subNonNegative(allocation.savings, fromSavingsTotal)`、赤字のとき `totalSweep − fromSavingsTotal` とする。`Yen.subNonNegative` は 0 以上の安全な整数どうしの差（`NonNegativeYen − NonNegativeYen`）を取るプリミティブであり、差が必ず安全な整数に収まるため失敗しない。
- `unreflectedCostTotal`・`mainRemaining`・`sweepReduction`・`savingsNet` の 4 つは `settlements` に列として保存しない。`fromSavingsTotal` も列を足さず、閉じたサイクルの `from_savings = 1` の支出合計から毎回集計する（閉じたサイクルの支出は変わらないため、確定時と一致する）。完了した精算では、集計した `fromSavingsTotal`、保存した列（写した残高・`net_balance`・`flow_sweep`・`debit_refill`・`total_sweep`）、および保存列から復元した `allocation` を `restoreDerivedTotals` に渡して 4 項目を求め直す。`unreflectedCostTotal` は正味残高の式を解いた `netBalance(saved.balances, 0) − saved.netBalance` で求め、未反映のなかった精算では 0 円になる。

`ReadySettlement` は、検証を通らない入力で `computeSettlement` を呼ぶ経路を、型の上で無くすための型である。そのために、次の 2 つを両方行う。

- コンストラクターを `private` にし、作れるのを `ReadySettlement.validateForCompletion` だけにする。
- `#` で始まるフィールド（JavaScript の private フィールド）を 1 つ持たせる。

2 つ目が要るのは、TS が型を「構造」で比べるためである。`private` コンストラクターだけでは、同じフィールドを持つオブジェクトリテラルを `ReadySettlement` 型の変数に代入できてしまう。`#` のフィールドがある class には、構造が同じでも代入できない。どちらの挙動も、手元で TS 7.0.2 で確認した。

#### 配分と振替

```ts
// 総スイープ額の符号で、2 つの場合に分ける［要件 §5.3-4］
type Allocation =
  | { readonly kind: "surplus"; readonly extraRepayment: NonNegativeYen; readonly savings: NonNegativeYen }
  | { readonly kind: "deficit"; readonly shortfall: PositiveYen };

type Transfer =
  | { readonly kind: "debit_refill";       readonly amount: PositiveYen }   // メイン → デビット
  | { readonly kind: "debit_return";       readonly amount: PositiveYen }   // デビット → メイン（余剰回収）
  | { readonly kind: "extra_repayment";    readonly label: NonEmptyText; readonly amount: PositiveYen }
  | { readonly kind: "savings";            readonly amount: PositiveYen }
  | { readonly kind: "savings_withdrawal"; readonly amount: PositiveYen };  // 貯金 → メイン（赤字の補填・貯金からの戻し）
```

- 赤字のとき、`Allocation` は `deficit` になり、追加返済と貯金のフィールドそのものが無い。赤字なのに貯金へ振り替える、という組み合わせは作れない。
- `buildTransfers` は `{ debitRefill, extraRepayment, savingsNet }` と `rule` を受け取る。赤字のときに `extraRepayment` を `0` にする分岐は `computeSettlement` 側で `savingsNet` の算出と同時に行い、`buildTransfers` は貯金口座との振替を `savingsNet` の符号だけで決める（正なら `savings`、0 なら省略、負なら絶対値で `savings_withdrawal`）。これにより、貯金口座との振替は常に最大 1 行に相殺される［要件 §5.3-4］。
- 振替の金額は `PositiveYen` なので、0 円の振替は作れない（§1.3）。
- `Transfer` の `kind` は、schema §5.4 の `settlement_transfers.kind` と同じ値にする。

前回の外への振替は、前回の精算の振替の行から、1 つの関数で求める［要件 §6］。

```ts
// チェック済みの savings ＋ extra_repayment − savings_withdrawal。debit_refill・debit_return は数えない
function previousOutflow(transfers: readonly { readonly transfer: Transfer; readonly checked: boolean }[]): Yen;
```

#### 完了と取り消し

```ts
type CompletedSettlement = {
  readonly id: SettlementId;
  readonly cycleId: CycleId;
  readonly input: CompletedInput;
  readonly result: SettlementResult;
  readonly budgetLeftover: BudgetLeftover;
  readonly completedAt: Instant;
};

// 予算の枠の、1 サイクルの額と支出（src/domain/settlement/budget-leftover.ts）
type BoxSpending = {
  readonly budgetBoxId: BudgetBoxId;
  readonly name: NonEmptyText;
  readonly cycleAmount: BoundedYen;
  readonly spent: BoundedYen;                     // 「貯金から出す」の印を付けた支出は含めない
};

// 確定済みの精算の、予算の余り。マイナスは超過を表す
type BudgetLeftover = {
  readonly boxes: readonly { readonly budgetBoxId: BudgetBoxId; readonly name: NonEmptyText; readonly leftover: Yen }[];
  readonly unrecorded: Yen;                       // 余りに足す記録漏れ（unrecordedAmount の符号を反転した額）
  readonly total: Yen;
};

// 要件 §6 予算の余り
function budgetLeftover(boxes: readonly BoxSpending[], unrecordedAmount: Yen): Result<BudgetLeftover, YenError>;

// 完了時の入力の写し。schema §5.1〜§5.3 が保存している列だけで作れる形にする
type CompletedInput = {
  readonly salary: NonNegativeYen;
  readonly extraIncome: NonNegativeYen;
  readonly extraIncomeMemo: NonEmptyText | null;
  readonly costLines: readonly ConfirmedCostLine[];
  readonly balances: Balances;
  readonly nextVariableBudget: NonNegativeYen;
};

// 要件 §5.3-5
type UndoTarget = { readonly id: SettlementId; readonly cycleId: CycleId };   // 判定に使うのは ID だけ

function planUndo(
  target: UndoTarget,
  latest: SettlementId,
  nextCycle: { readonly expenseCount: number },
): Result<UndoPlan, UndoError>;

type UndoError =
  | { readonly type: "NotLatest" }
  | { readonly type: "NextCycleNotEmpty" };
```

`CompletedSettlement` は、`ReadySettlement` を持たない。`db` は履歴の一覧や取り消しのために、D1 の行から `CompletedSettlement` を組み立てる。そのとき、次の 2 つの理由で `ReadySettlement` は作れないためである。

- `ReadySettlement` を作れるのは `validateForCompletion` だけで、それは開いたサイクル（`OpenCycle`）を受け取る。完了した精算のサイクルは閉じている。
- 配分ルール（`SweepRule`）は、schema §5.1 に保存していない。完了後にマスタの配分ルールを変えると、当時のルールは DB から分からない。当時の配分の結果は `extra_repayment`・`savings` の列と振替の行に残っているので、履歴の表示には足りる。

そこで、`ReadySettlement` は「完了するときの計算の入力」専用とし、完了後は保存した列だけから作れる `CompletedInput` に置き換える。`result` の各値も、schema §5.1 の計算結果の 11 列、§5.4 の振替の行、および対象サイクルの `from_savings = 1` の支出合計（`fromSavingsTotal`）から作る。`unreflectedCostTotal`・`mainRemaining`・`sweepReduction`・`savingsNet` は、`restoreDerivedTotals` で求め直す。`allocation` は、`total_sweep` が 0 以上なら `surplus`（`extra_repayment`・`savings` の列）、負なら `deficit`（`shortfall` は `total_sweep` の符号を反転した値）とする。

完了した精算の予算の余り（`budgetLeftover`）も DB に列を持たず、`src/domain/settlement/budget-leftover.ts` の `budgetLeftover` で毎回算出する［要件 §6］。

- 確定時も履歴一覧も、同じ SQL と `budgetLeftover` 関数で求めるため、2 つの画面で値がずれない。
- `budgetLeftover` はステップ 4 の見込みと共用する `result` には入れず、`CompletedSettlement` だけに持たせる（確定前には出さない［要件 §5.3-5］）。
- `unrecorded` は画面で符号を反転させないよう `Yen.negate(unrecordedAmount)` として返す。枠ごとの余りは `Yen.subNonNegative(cycleAmount, spent)`、合計は `Yen.sum` で求める。
- 枠の並び順と名前はマスタ上の現在の値を使い、枠ごとの支出は読み出した時点のカテゴリと予算の枠の対応で集計する。詳細は §7.7.1 にまとめる。

### 3.6 ダッシュボード

ダッシュボードの値［要件 §5.1・§6 予算の枠とダッシュボード］は、1 つの入力から 1 つの出力を作る関数にまとめる。

```ts
function buildDashboard(input: DashboardInput): DashboardView;   // 失敗しない（§1.2）

type DashboardInput = {
  readonly today: PlainDate;
  readonly cycle: OpenCycle;
  readonly cycleStart: PlainDate;
  readonly settlementTargetDate: PlainDate;
  readonly usage: ReadonlyMap<BudgetBoxId, BoxUsage>;   // 枠ごとの、今のサイクルの支出（fromSavings === false のみ）
};

// 今のサイクルの支出（fromSavings === false のみ）を、発生日で絞って集計する
type BoxUsage = {
  readonly cycleTotal: CycleTotal;                      // サイクル全体
  readonly todayTotal: CycleTotal;                      // 発生日が今日
  readonly sinceWeekStartTotal: CycleTotal;             // 発生日が週初め以降
  readonly byDate: ReadonlyMap<PlainDate, CycleTotal>;  // 発生日ごとの支出合計（支出がない日は無い。平日型の枠の日次計算に使う）
};

// どちらも BoundedYen（1兆円以下）。集計の契約が違うので、名前を分ける
type CycleTotal = BoundedYen;     // 今のサイクルで集計する。サイクルの合計の上限で抑える
type CalendarTotal = BoundedYen;  // 発生日で集計する。暦週はサイクルの境目をまたぐ。暦週の合計の上限の判定にだけ使う

// 平日型の枠の、今日の超過の引き先と額
type OverflowToday = { readonly budgetBoxId: BudgetBoxId; readonly amount: BoundedYen };

type DashboardView = {
  readonly boxes: readonly BoxView[];          // cycle.boxes と同じ順
  readonly settlementDue: boolean;             // 目安日の当日か、過ぎた
};

type BoxView =
  | {
      readonly kind: "weekday";
      readonly budgetBoxId: BudgetBoxId;
      readonly dailyAmount: BoundedYen;
      readonly cycleAmount: BoundedYen;
      readonly today: { readonly kind: "weekday"; readonly remaining: BoundedYen } | { readonly kind: "not_weekday" };
      readonly carriedOver: BoundedYen;           // 貯めた分（表示用の額。今日の分の余りは翌日に入る）
      readonly overflowToday: OverflowToday | null; // 今日の支出のうち、ほかの枠から引いた額。無ければ null
    }
  | {
      readonly kind: "period";
      readonly budgetBoxId: BudgetBoxId;
      readonly cycleAmount: BoundedYen;
      readonly weekAllowance: Yen;                // 今週の枠
      readonly weekAllowanceChange: Yen | null;   // 今週の枠の増減（目安日を過ぎた週は null）
      readonly weekRemaining: Yen;                // 今週の残り
      readonly cycleRemaining: Yen;               // サイクルの残り
      readonly overflowReceived: BoundedYen;      // サイクルの残りのうち、平日型の枠の超過で引いた合計
      readonly dailyGuide: Yen | null;            // 1日の目安（0 以上。精算目安日の当日からは null）
    };
```

- 枠の名前は計算に使わないので、`BoxView` には入れない。`GET /api/dashboard` と `POST /api/expenses` の応答で、マスタの今の名前を添える（`overflowToday` には引き先の枠名 `fromBoxName` を添える）。
- 「貯金から出す」の印を付けた支出（`from_savings = 1`）は、`DashboardRepository.loadUsage` の 2 つの枠集計（サイクル・週・今日の合計と、発生日ごとの合計）のどちらからも除く［要件 §5.1］。あわせて同じ読み取りバッチで今のサイクルの `fromSavingsTotal`（`CycleTotal`）を集計し、`buildDashboard` には渡さず、`getDashboard` と `recordExpense` が応答へ添えて返す。
- `buildDashboard` は平日型の枠を `carryOver` で先に日次計算し、日ごとの超過を期間型の枠へ渡す。超過の引き先は、サイクルの枠の並びで最初の期間型の枠とする。期間型の枠がなければ引かず、`overflowToday` は `null` にする（初期版では起きない）。平日型の余りをほかの枠へ足すことや、あとから出た余りで前の日の超過を埋め戻すことはしない［要件 §5.1・§6］。
- 平日型の枠は、1 日の支出を「その日の分 → 貯めた分 → 超過」の順に当てる（`settleDay`）。`today.remaining`・`carriedOver`・`overflowToday.amount` はいずれも 0 以上（`BoundedYen`）とし、サイクルの残りは持たない。貯めた分の加算は合計の上限（1兆円）で頭打ちにし、ダッシュボードの計算を失敗させない（実際の家計では届かない）。
- 貯めた分と超過は、サイクル開始日から今日までの支出の記録から毎回計算し、DB には保存しない。過去の支出を修正・削除すると自動で計算し直される。
- 今日・今週・発生日ごとの合計は、今のサイクルの印のない支出だけで数える。精算した日は、精算より前に記録した今日の支出が前のサイクルに入るため、新しいサイクルの今日の残りは満額、貯めた分は 0 円から始まる。

期間型の今週の枠と今週の枠の増減は、`src/domain/budget/week-allowance.ts` の 2 つの関数で求める［要件 §6］。

```ts
// 週初め = max(今週の月曜日, サイクルの開始日)
// 目安日が週初め以前（目安日を過ぎた週）→ remainingAtWeekStart
// それ以外 → floor(remainingAtWeekStart × 今週のサイクル内日数 ÷ 週初めからのサイクルの残り日数)
//   今週のサイクル内日数 = 週初め〜min(日曜日, 目安日の前日) の日数
//   週初めからのサイクルの残り日数 = 週初め〜目安日の前日 の日数
function weekAllowance(remainingAtWeekStart: Yen, weekStart: PlainDate, target: PlainDate): Yen;

// 今週の枠の増減 ＝ 今週の枠 − 均等に割った今週の枠
// 均等に割った今週の枠 ＝ floor(cycleAmount × 今週のサイクル内日数 ÷ サイクル開始日〜目安日の前日の日数)
// 目安日がサイクル開始日以前または週初め以前（目安日を過ぎた週）→ null
function weekAllowanceChange(
  allowance: LinearYen,
  cycleAmount: BoundedYen,
  dates: { readonly cycleStart: PlainDate; readonly weekStart: PlainDate; readonly target: PlainDate },
): Yen | null;
```

- `remainingAtWeekStart` は、`cycleAmount − (cycleTotal − sinceWeekStartTotal) − 週初めより前の平日型の超過合計` である。週初めより前の支出と超過だけを引くので、今週の支出や超過で今週の枠が変わることはない。
- `weekAllowanceChange` は、均等に割った今週の枠の割り算に `Yen.floorShare` を使う。`weekAllowance` は週初めからの残り日数で割るのに対し、均等に割った今週の枠はサイクル開始日から次回精算目安日の前日までの総日数で割る。
  - 目安日がサイクル開始日以前または週初め以前（目安日を過ぎて未精算の週）は、割り振る日数が残っていないため `null` を返す。
  - サイクルの最初の週は、`weekStart = cycleStart` かつ週初めより前の支出・超過が 0 円のため、必ず 0 円になる。
  - 平日型の超過で週初めの残りが減った分も、`allowance` を通じてこの増減に含まれる。平日型の枠は「貯めた分」が同じ役割を持つため、増減の項目を持たない。
- 期間型の `dailyGuide`（1日の目安）は、精算目安日の当日以降（`today >= target`）なら `null` とする。それ以外は、今朝のサイクルの残り（`cycleAmount − (cycleTotal − todayTotal) − 発生日が今日より前の平日型の超過合計`）を「今日から目安日の前日までの日数（今日を含む）」で割って切り捨て、マイナスなら 0 円とする［要件 §6］。今日の支出と今日の超過は今朝のサイクルの残りに含めないため、当日中は動かない。

## 4. 計算関数の一覧

`domain` の公開関数と、対応する要件、性質ベースのテストで確かめる性質を一覧にする。性質のテストは、[コード構成・コーディング規約](coding-guide.md) §5.2 の約束により必須である。

### 4.1 暦（`domain/calendar/`）

| 関数 | 要件 | 性質 |
| :--- | :--- | :--- |
| `PlainDate.fromInstant(i: Instant): PlainDate` | 要件 §6 タイムゾーン | `Date` で JST に変換した日付と一致する |
| `PlainDate.addDays(d, n): Result<PlainDate, PlainDateError>`・`daysBetween(a, b)` | ― | `daysBetween(d, addDays(d, n)) = n`。整数でない `n` と、範囲の外に出る結果は失敗する |
| `PlainDate.dayOfWeek(d)`・`weekStart(d)` | 要件 §6（今週は月〜日） | `weekStart(d)` は月曜日で、`d` との差が 0〜6 日 |
| `isWeekday(d)`・`weekdaysBetween(range: DateRange)` | 要件 §6（平日） | 土日と祝日の表にある日は平日でない。`weekdaysBetween` は範囲を 2 つに分けて数えた和と一致し、範囲の日数を超えない |
| `dayIn(month: PlainMonth, day: DayOfMonth): PlainDate` | 要件 §4 用語・§5.4（無い日は月末） | 結果は必ずその月の中にある。給料日と引き落とし日の両方に使う |
| `nextPaydayAfter(date: PlainDate, payday)`・`samePayPeriod(start, today, payday)` | 要件 §5.3・§5.4 | `nextPaydayAfter` は `date` より後で最初の給料日を返す（9999 年 12 月の給料日以後は失敗）。`samePayPeriod` は開始日より後・当日以前に給料日が無いときだけ `true`（開始日当日は数えず、次の給料日当日は含む） |
| `settlementTargetDate(cycleStart: PlainDate, payday, offset: OffsetDays): Result<PlainDate, _>` | 要件 §5.4、schema §3.1.1 | 結果は `cycleStart` より後で、次の給料日を追い越さない。9999-12-31 を超えるときだけ失敗する |
| `payMonth(date: PlainDate, payday): Result<PlainMonth, _>` | 要件 §4 用語（給料月） | 結果の月の給料日は `date` 以前で、その次の給料日は `date` より後。1900 年 1 月の給料日より前の日付だけ失敗する |
| `IntervalMonths.of(n)`・`IntervalMonths.dividesYear(n)` | 要件 §4 用語・§6 | 2〜60 の整数だけを受け入れ、12 の約数（2・3・4・6・12）のときだけ `dividesYear` が `true` |
| `PlainMonth.monthsBetween(a, b)`・`PlainMonth.addMonths(m, months)` | 要件 §4 用語 | `addMonths(a, monthsBetween(a, b)) = b`（`monthsBetween(a, addMonths(a, n)) = n`）。整数でない月数と 1900 年 1 月〜9999 年 12 月の範囲外は `OutOfRange` で失敗する |

祝日の表は `src/domain/calendar/holidays.ts` に、国民の祝日と振替休日の日付の一覧として持つ。毎年、内閣府が翌年の祝日を公表したら更新する［要件 §4 用語］。表にない年の日は、土日でなければ平日とみなす。

### 4.2 精算（`domain/settlement/`）

| 関数 | 要件 | 性質 |
| :--- | :--- | :--- |
| `netBalance(balances: Balances, unreflected: BoundedYen): LinearYen` | 要件 §4 用語・§6 | 2 つの場所の間で同じ額を動かしても（例：メイン −x、デビット +x）、結果が変わらない。カードの未払いを x 増やし、メインを x 増やしても（カードからの借り入れにあたる）、変わらない。未反映の額を x 増やすと、結果は x 減る |
| `previousOutflow(transfers): Yen` | 要件 §6 | 未チェックの行と `debit_refill`・`debit_return` の行を足しても、結果が変わらない |
| `computeSettlement(input): SettlementResult` | 要件 §6 月次精算・例1〜例10 | 例1〜例10 と一致する。`unrecordedAmount = expectedNetBalance − netBalance`。`totalSweep ≦ flowSweep` かつ `totalSweep ≦ main + fromSavingsTotal − debitRefill − mainRequired` で、どちらかが等号。お金を使って支出を 1 件記録し、正味残高もその分だけ減らすと、`unrecordedAmount` は変わらない。正味残高が同じなら、印のない支出を記録してもしなくても `totalSweep` は変わらず、差は `unrecordedAmount` に移る（記録したかどうかで、振り替える額が変わらない）。印を付けた支出 P 円をカードで払った精算は、その買い物がない精算と、`unrecordedAmount`・`totalSweep`・`allocation`・（`mainRemaining − mainRequired`）が等しく、`savingsNet` だけが P 円減る（3 種類の配分ルールすべて）。入力がすべて合計の上限ちょうどでも正しい値を返す |
| `restoreDerivedTotals(saved)` | 要件 §6 | `computeSettlement` の結果から保存列と `fromSavingsTotal`・`allocation` を取り出して渡すと、元の `unreflectedCostTotal`・`mainRemaining`・`sweepReduction`・`savingsNet` と一致する |
| `budgetLeftover(boxes: readonly BoxSpending[], unrecordedAmount: Yen): Result<BudgetLeftover, YenError>` | 要件 §5.3-5・§5.6・§6（予算の余り・計算例 1・2） | 枠ごとの余りは `枠のサイクルの額 − その枠の印のない支出合計` となり、支出が 1 件もない枠では枠の額がまるごと余りになる。余りの合計（`total`）は `当月の変動費の枠 −（支出合計 − 貯金から出した額 ＋ 記録漏れ）`（`当月の変動費の枠 − 変動費の実績合計`）と必ず一致する。`unrecorded` は `−記録漏れ` となり、記録漏れがマイナスのときはプラスになる。「貯金から出す」の印を付けた支出を増減させても結果は変わらない。平日型の超過は期間型の枠へ移さず、各枠の支出だけで枠ごとの余りを計算する。合計が安全な整数の範囲を超えたときは `OutOfSafeRange` で失敗する |
| `needsUnrecordedConfirmation(amount: Yen): boolean` | 要件 §5.3-4 | `amount < 0` または `amount ≧ 5,000` のときだけ `true` |
| `allocate(total: Yen, rule: SweepRule): Allocation` | 要件 §6 総スイープ額の配分・端数処理 | `surplus` なら `extraRepayment + savings = total`、`0 ≦ extraRepayment ≦ total`。`deficit` なら `shortfall = −total` |
| `buildTransfers(result, rule): readonly Transfer[]` | 要件 §5.3-4 | 0 円の振替が無い。`savingsNet` が正なら `savings`、0 ならなし、負なら `savings_withdrawal` の最大 1 行になる。赤字（`extraRepayment = 0`・`savingsNet < 0`）なら `savings_withdrawal` があり、`savings` と `extra_repayment` が無い |
| `ReadySettlement.validateForCompletion(...)` | 要件 §5.3、schema §4.4・§5.1 | 入力がすべて揃い、古くなく、必要な確認がそろえば必ず成功する。どれか 1 つでも欠ければ必ず失敗する |
| `planUndo(...)` | 要件 §5.3-5 | 直近で、次のサイクルに支出が無いときだけ成功する |

### 4.3 定期支出（`domain/recurring-cost/`）

| 関数 | 要件 | 性質 |
| :--- | :--- | :--- |
| `reserveInstallment(chargeAmount, intervalMonths): PositiveBoundedYen` | 要件 §6 端数処理（`ceil(1 回の額 ÷ N)`） | `1 回の額 ≦ m × N < 1 回の額 ＋ N`（N は 2〜60） |
| `ReserveSchedule.of`・`isChargeMonth`・`lastChargeOnOrBefore`・`nextChargeOnOrAfter` | 要件 §4 用語・§5.3-2・§5.4 | 12 の約数は `renewalYear` を `null` にそろえ、約数でなければ必須。連続する引き落とし月の間隔が常に N か月で、登録した年月より前にも N か月おきにさかのぼる。`lastChargeOnOrBefore ≦ 基準日 ≦ nextChargeOnOrAfter` で間に別の引き落とし日がなく、`nextChargeOnOrAfter` の年月で保存し直しても引き落とし月の並びが変わらない |
| `initialCostLine(cost): CostLine`・`initialCostLines(costs)` | 要件 §5.3-2、schema §5.2 | `variable` だけが `unconfirmed` になる |
| `refreshCostLines(lines, costs)` | 要件 §5.3 | `edited` な行・`adhoc` は変化しない。同じマスタで再度適用しても結果が変わらない（冪等性） |
| `chargedCostTotal(lines, period)` | 要件 §6 | 期間を 2 つに分けて求めた和と一致する（`adhoc` は片方にだけ入れる）。`annual_reserve` の月割り積立額は結果に影響しない |
| `recentCharges(lines, period, today, unreflected)` | 要件 §5.3-3 | 0 円の行と `adhoc` は含めない。最後の引き落とし日が 7 日前以降の項目と、`unreflected` に含まれる項目だけを返す |
| `unreflectedCostTotal(lines, period, unreflected)` | 要件 §6 | `unreflected` が空なら 0 円。期間中に 2 回以上引き落とされても最後の 1 回分だけを足し、期間中に引き落とし日が来ていない行は足さない |
| `pendingCostTotal(lines, pending)` | 要件 §6 | `annual_reserve` と `adhoc` の行を足しても、結果が変わらない |
| `annualReserveBalance(lines, history, settledOn)` | 要件 §6 | 引き落とし月の引き落とし日の直後の精算では、その精算の月割り積立額だけになる。N＝60 を含め、前回の引き落とし日より前の精算で差し引いた積立は残高に入らない |
| `lowVariableWarnings(...)` | 要件 §5.3-2 | 前回実績が無ければ空。`amount × 2 < previous` または `amount = 0` のときだけ警告がある |
| `occasionalHints(...)`・`renewalReminders(...)` | 要件 §5.3-2 | `renewalReminders` は給料月が引き落とし月に当たる項目だけを返す（例のテストで確かめる） |
| `renderRecurringCosts(costs, today): string` | 要件 §4 用語・§5.4 | 使用中の項目だけを出力する。まとめ払い積立は、N＝12 なら年払い表記（`年払い \| 年額 …円 \| 引き落とし日：毎年M月D日`）、N≠12 なら `まとめ払い \| Nか月ごとに …円 \| 引き落とし日：次はYYYY年M月D日` の形にする（次の引き落とし日が暦の上限を超えるときは `引き落とし日：範囲外`）。「読み方」にまとめ払いの説明を載せる。合計の「年払いの合計（1年分）」は N＝12 だけを足し、N≠12 があるときだけ月割り積立額を足した「まとめ払いの積立の合計（1か月分）」を別行で出す |

### 4.4 予算の枠とダッシュボード（`domain/budget/`）

| 関数 | 要件 | 性質 |
| :--- | :--- | :--- |
| `cycleBudgetBox(box, start, target)` | 要件 §6 | `weekday` の `cycleAmount` は `dailyAmount × 平日数`。`period` はマスタの額のまま |
| `weekAllowance(remaining, weekStart, target)` | 要件 §6（`floor`、目安日を過ぎた週は残り全部） | `remaining ≧ 0` なら `0 ≦ 結果 ≦ remaining`。各週に今週の枠をちょうど使い切れば、サイクル内の各週の枠の和がサイクルの額と一致する。使い残した分は次の週の枠に繰り越すので、支出が無ければ和はサイクルの額を超える |
| `weekAllowanceChange(allowance, cycleAmount, dates): Yen \| null` | 要件 §5.1・§6（今週の枠の増減・計算例 1・2） | サイクルの最初の週は必ず 0 円になる。目安日がサイクル開始日以前または週初め以前（目安日を過ぎた週）なら `null` を返す。前の週までの支出を増やすと、増減は大きくならない（単調非増加）。平日型の超過で減った分も `allowance` を通じて増減に含まれる |
| `settleDay(carriedOver, day)`・`carryOver(input)` | 要件 §6（平日型の貯めた分・超過） | 1 日ごとに「その日の分 → 貯めた分 → 超過」の順で充て、どの結果も 0 以上になる。サイクルの開始日は `today.carriedOver = 0`。土日・祝日には 1日の目安額が付かず、後の日に余りが出ても前の日の超過は埋め戻さない |
| `buildDashboard(input): DashboardView` | 要件 §5.1・§6 | 精算目安日より前は、`今日の残り（平日でない日は 0） ＋ 貯めた分 ＋ 明日以降の平日型の分 ＋ 期間型のサイクルの残り ＝ 変動費の枠 − 印のない支出の合計` が成り立つ。サイクルの開始日には貯めた分が 0 円であり、平日でない日は平日型の今日が `not_weekday` になる。平日型の今日の残り・貯めた分・今日の超過と期間型の 1日の目安はいずれも 0 以上になる。今日の期間型の支出や平日型の超過を増やしても 1日の目安は変わらず、精算目安日の当日以降は `null` になる。期間型の支出を増やしても平日型の値は変わらない。期間型の `weekAllowanceChange` は `weekAllowanceChange` の規則に従い、目安日を過ぎた週は `null` になる |

### 4.5 明細（`domain/statement/`）

| 関数 | 要件 | 性質 |
| :--- | :--- | :--- |
| `renderStatement(rows, adjustment): string` | 要件 §5.7 | カテゴリ別合計の和が「普段の支出」と一致し、`普段の支出 ＋ 記録漏れ ＝ 変動費の実績合計` が成り立つ。「使った額の全部」が出るとき、その値は印の有無を問わない支出額の合計と記録漏れの和に一致する。ポイントだけを変えた入力に対して、合計の行が変わらない |

`renderStatement` は、1 サイクル分の支出（`rows`）と、精算の記録漏れ（`adjustment`）から Markdown の本文を作る。出力は次の順に並ぶ。

1. **支出明細**（`## 支出明細`）：支出を 1 件 1 行で、日付・カテゴリ・メモ・金額の順に出す。金額は支出額である。ポイントを使った明細は元の金額と使ったポイントを、印を付けた明細（`fromSavings: true`）は「貯金から」を括弧内に併記する（例：`10,000円（貯金から）`、ポイント併用時は `3,000円（元 3,500円、ポイント 500、貯金から）`）。並びは発生日の昇順で、同じ日は登録 ID の昇順とする。
2. **カテゴリ別合計**：印のない支出（`fromSavings: false`）だけを対象に、カテゴリごとの支出額の合計を、支出明細に初めて出てきた順に出す。見出しは、印を付けた支出の支出額の合計が 1 円以上なら `## カテゴリ別合計（貯金から出した分を除く）`、0 円なら `## カテゴリ別合計` とする。印を付けた支出が全額ポイント払いのみで合計が 0 円のときも、括弧書きは付けない。
3. **合計**（`## 合計`）：末尾に次の行をこの順で出す。金額はいずれもポイントを引いたあとの支出額で数える。
   - `- 普段の支出：…円`：印のない支出の支出額の合計である。ポイントも記録漏れも含めない。支出が 0 件でも常に出す（0 円のときは `- 普段の支出：0円`）。
   - `- 記録漏れ：…円`：精算が完了したサイクル（`adjustment` が `null` でない）で、記録漏れが 0 円でないときだけ出す。マイナスもそのまま出す（例：`-2,000円`）。
   - `- 貯金から出した額：…円`：印を付けた支出の支出額の合計が 1 円以上あるときだけ出す。全額ポイント払いのみで合計が 0 円のときは出さない。
   - `- 使った額の全部：…円`：`普段の支出 ＋ 記録漏れ ＋ 貯金から出した額` である。「記録漏れ」か「貯金から出した額」のどちらかが出るときだけ出す。

「普段の支出」にポイントと印を付けた支出を含めないのは、どちらも精算の変動費の実績に入らないためである。こうしておくと、普段の支出に記録漏れを足した額が、精算履歴の変動費の実績合計と一致する［要件 §5.7・§6］。

出力の例を示す（数値はすべてダミー値）。記録漏れが 2,000 円、貯金から出した額が 100,000 円のときは次の形になる。

```markdown
## 支出明細
- 2026-12-10 | 食費 |  | 12,000円
- 2026-12-11 | 家電 | 洗濯機 | 100,000円（貯金から）
- 2026-12-12 | 外食 | 昼 | 3,000円

## カテゴリ別合計（貯金から出した分を除く）
- 食費：12,000円
- 外食：3,000円

## 合計
- 普段の支出：15,000円
- 記録漏れ：2,000円
- 貯金から出した額：100,000円
- 使った額の全部：117,000円
```

メモとカテゴリ名は、利用者が入力した文字列である。そのため出力の前に、改行を含む空白の連続を 1 つの空白にまとめ、Markdown の記号をエスケープする。メモに改行や `|` が入っていても、1 件 1 行の構造は崩れない。

### 4.6 1か月の計画（`domain/plan/`）

`src/domain/plan/monthly-plan.ts` に、1か月の計画の計算と枠の額の当てはめ、および前回の実績の集計を置く［要件 §6 1か月の計画］。

| 関数 | 要件 | 性質 |
| :--- | :--- | :--- |
| `computeMonthlyPlan(input: MonthlyPlanInput)` | 要件 §6（1か月の計画・計算例 1〜7） | 要件 §6 の計算例 1〜7 の余る額・内訳・平日を数える期間と一致する。期間型の枠の額を増やした分だけ余る額が減る。アーカイブ済みの定期支出と不定期の項目は定期支出の合計に影響しない |
| `computePreviousPlanActual(snapshot: PreviousSettlementSnapshot)` | 要件 §6（前回の実績） | 臨時収入・臨時固定費（`adhoc`）・貯金から出した額を含めず、発生した不定期と記録漏れを反映する |
| `applyPlanBudgetBoxAmounts(current, inputs)` | 要件 §5.4 | 既存のすべての枠の額だけを差し替え、名前・型・並び順を保つ。知らない ID・重複・不足はいずれも拒む |

各関数の組み立ては、既存のドメイン関数と `Yen` の演算を組み合わせて行う。

- **`computeMonthlyPlan`**：
  - **平日を数える期間**：今のサイクルの次回精算目安日と今日の遅い方（`PlainDate.later`）を開始日とし、その開始日から `settlementTargetDate` で求めた次の目安日の前日を終了日とする。日付が暦の範囲を超えると `CalendarOutOfRange` を返す。
  - **枠のサイクルの額**：求めた期間と枠の一覧を `buildCycleBudgetBoxes`（`domain/budget/budget-box.ts`）へ渡し、各枠のサイクルの額と合計を求める。
  - **定期支出の合計**：使用中の定期支出だけを対象とする。毎月定額は登録額、まとめ払い積立は `reserveInstallment`（`domain/recurring-cost/recurring-cost.ts`、`ceil(1 回の額 ÷ N)`）、毎月変動は目安額（なければ 0 円とし、`unestimatedVariables` に項目名を入れる）を数える。不定期は合計に入れず、`occasional` に別で集める。合計に数えた件数は `includedCount` として返す（まとめ払い積立も 1 件に数える）。
  - **金額の足し引き**：`Yen.linear` には項の数の上限があるため、定期支出の合計は `Yen.sumBounded` で先に求める。定期支出または枠の合計が 1兆円を超えると `AboveTotalLimit`（`scope: "plan"`）を返す。最後に、給料の見込みから定期支出の合計と枠の合計を `Yen.linear` で引く。
- **`computePreviousPlanActual`**：直近の確定済み精算の行から `adhoc` を除いた合計を `Yen.sumBounded` で求め、変動費の実績合計を `expenseTotal − fromSavingsTotal ＋ unrecordedAmount` で求める。合計や加算が範囲を超えると `PreviousActualOutOfRange` を返す。
- **`applyPlanBudgetBoxAmounts`**：送られた `{ id, amount }` の一覧を検証し、既存の枠にない ID は `UnknownBudgetBoxId`、同じ ID の重複は `BudgetBoxIdDuplicated`、既存枠の不足は `BudgetBoxMissing` で拒む。

## 5. 不変条件の置き場所

1 つの制約を、どの層で守るかを決める。DB の `CHECK` と型の両方で守るものは、「どちらかが壊れても、もう片方で止まる」ように二重にしている。

| 不変条件 | 型 | 生成関数 | DB の `CHECK` | テスト |
| :--- | :---: | :---: | :---: | :--- |
| 金額は整数で、入力は 0〜1億円（`PositiveYen` の項目は 1〜1億円）［要件 §6 金額の制約］ | ○ | ○ | ○ | 性質 |
| 支出額と使ったポイントの合計は 1 円以上 | ○（`SpentAmount`） | ○（`spentAmount`） | ○ | 性質 |
| 比率は 0〜10000 | ○ | ○ | ○ | 性質 |
| 配分ルールごとの必須項目 | ○（§3.4） | ― | ○ | 例 |
| 予算の枠の型ごとの必須項目 | ○（§3.1） | ― | ○ | 例 |
| まとめ払い積立の間隔（2〜60）と基準年（12 の約数は NULL、約数でなければ 1900〜9999） | ○（`IntervalMonths`・`ReserveSchedule`） | ○（`IntervalMonths.of`・`ReserveSchedule.of`） | ○ | 性質・例 |
| 閉じたサイクルの支出を編集しない | ○（§3.1） | ― | トリガー［schema §4.5］ | 結合 |
| 発生日は現サイクルの開始日〜当日 | ― | ○（`checkOccurredOn`） | ― | 性質 |
| 0 円の振替を作らない | ○（§1.3） | ― | ○（`amount >= 1`） | 性質 |
| 完了した精算には入力と結果がすべてある | ○（`CompletedSettlement`・`CompletedInput`） | ― | ○ | 結合（行からの組み立て） |
| 計算は検証を通った入力でしか行わない | ○（`ReadySettlement` の `private` コンストラクター） | ○ | ― | ― |
| 追加返済＋貯金＝総スイープ額 | ― | ― | ― | 性質 |
| 写した残高は、入力後に支出が変わったら無効 | ― | ○（`ReadySettlement.validateForCompletion`） | トリガー［schema §4.4・§4.5］ | 結合・シナリオ |
| アーカイブしていないカードは 10 枚以下 | ― | ― | ―（契約で判定［schema §7 A7］） | 例 |
| 開いているサイクルは常に 1 件 | ― | ― | 部分ユニークインデックス［schema §4.1］ | 結合 |
| 取り消しは直近かつ次のサイクルが空のときだけ | ― | ○（`planUndo`） | 外部キーの `RESTRICT`［schema §5.5］ | 性質・シナリオ |

「追加返済＋貯金＝総スイープ額」だけは、型でも DB でも守れない。そのため、性質ベースのテストとミューテーションテストの両方で確かめる。

## 6. ユースケースと口（ports）

### 6.1 口は「操作の単位」で切る

`ports.ts` のリポジトリは、テーブルごとの CRUD ではなく、ユースケースが必要とする操作の単位で定義する。

```ts
interface SettlementRepository {
  loadDraftContext(): Promise<DraftContext | null>;   // 未セットアップは null。サイクル・下書き・マスタ・合計・前回実績を 1 バッチで読む
  startDraft(cycleId: CycleId, lines: readonly CostLine[], now: Instant): Promise<void>;
  saveDraft(id: SettlementId, cycleId: CycleId, write: DraftStepWrite): Promise<boolean>;
  complete(command: CompleteSettlementCommand): Promise<Result<CompletedSettlement, CompleteConflict>>;
  undo(plan: UndoPlan): Promise<Result<void, UndoConflict>>;
}
```

テーブル単位で切ると、「精算を閉じ、振替を書き、次のサイクルを作る」という一連の書き込みを、ユースケースが複数回の呼び出しで組み立てることになる。途中で失敗すると、半端な状態が DB に残る。操作の単位で切れば、`db` が 1 回の D1 バッチ（トランザクション）にまとめられる［schema §5.5］。

下書き操作も同様に、操作の単位で分けている。`startDraft` は下書き行と初期の定期支出行（`settlement_cost_lines`）を 1 回の D1 バッチで作成し、並行リクエストが先に作成済みで `UNIQUE` 制約に当たった場合は既存の下書きを上書きせず戻る。`saveDraft` はステップごとの判別共用体 `DraftStepWrite` を受け取り、対象ステップの列（ステップ 2 では行一式）だけを更新する。あわせてステップ 3 の残高と未反映の選択は、保存時の `cycles.expense_change_count` と組で記録する。対象の下書きが無いときは何も書かずに `false` を返す（詳細は §7.3）。

`complete` と `undo` が `Result` を返すのは、事前検証からバッチ実行までの間にショートカット経由の支出が割り込む可能性があるためである。この場合はバッチ内のトリガーまたは外部キー制約で失敗し、バッチ全体がロールバックされる［schema §4.5・§5.5］。`db` 層はその失敗を `CompleteConflict`・`UndoConflict` として返す。

D1 は Workers 側から `BEGIN`〜`COMMIT` によるインタラクティブな読み書きトランザクションを使えない。バッチ実行は全体が成功するかロールバックされるかの二択であり、途中で読み取った値に応じて処理を分岐させることはできない。そのため、「事前条件を照合してから書き込む」処理はユースケース側で事前に確認したうえで、割り込み対策として DB トリガーでも再検証する（schema §4.5）。

一方、合計の上限（1兆円）についてはトリガーを設けない。判定から書き込みまでの間に別リクエストが割り込むと上限をわずかに超過する余地は残るが、1兆円は家計の実運用で到達しない値であるため許容する（2026-12-06 決定）。

### 6.2 ユースケースの一覧

| ユースケース | 主な口 | 要件 |
| :--- | :--- | :--- |
| `setUp` | `MasterRepository`・`Clock` | 要件 §5.9 |
| `recordExpense` | `ExpenseRepository` | 要件 §5.2 |
| `listExpenses`・`editExpense`・`deleteExpense` | `RecordRepository`・`ExpenseRepository`（合計の照合）・`CategoryRepository`・`Clock` | 要件 §5.2 |
| `recordShortcutExpense` | `ExpenseRepository`・`SetupRepository`（`requireSetup` から設定を取得）・`CategoryRepository` | 要件 §5.2 |
| `getDashboard` | `DashboardRepository`・`Clock` | 要件 §5.1 |
| `startSettlement`・`updateSettlementStep` | `SettlementRepository` | 要件 §5.3 |
| `completeSettlement` | `SettlementRepository`・`Clock` | 要件 §5.3 |
| `undoLastSettlement` | `SettlementRepository` | 要件 §5.3-5 |
| `checkTransfer` | `SettlementRepository`・`SetupRepository`・`Clock` | 要件 §5.3-5・§5.6 |
| `listSettlements` | `SettlementRepository`・`SetupRepository` | 要件 §5.6 |
| `exportStatement` | `StatementRepository`・`SetupRepository` | 要件 §5.7 |
| `getPlan`・`previewPlan`・`updatePlan` | `PlanRepository`・`Clock` | 要件 §5.4・§6 |
| マスタの編集（設定・予算の枠・カテゴリ・定期支出・カード） | `MasterRepository` | 要件 §5.4 |
| `sendReminders`（Cron） | `ReminderRepository`・`SetupRepository`・`PushSender`・`Clock` | 要件 §5.8 |

## 7. API

`contract` のスキーマ名は、`<操作>Request`・`<操作>Response` とする。ショートカット用の 1 本を除きすべて Cloudflare Access の配下に配置し、Worker 側でも Access の JWT を検証する［architecture §4.1］。

初回セットアップ（要件 §5.9）が完了するまでは、`POST /api/setup` 以外のエンドポイントは `NotSetUp` を返す。

| メソッドとパス | ユースケース |
| :--- | :--- |
| `POST /api/setup` | `setUp`（設定レコードと初回サイクルを 1 バッチで作成。作成済みなら `AlreadySetUp`） |
| `GET /api/dashboard` | `getDashboard` |
| `GET /api/expenses` ／ `POST /api/expenses` | 今のサイクルの支出の一覧 ／ `recordExpense` |
| `PATCH /api/expenses/:id` ／ `DELETE /api/expenses/:id` | `editExpense` ／ `deleteExpense` |
| `POST /api/shortcut/expenses` | `recordShortcutExpense`（Bearer トークン。Access をバイパス） |
| `GET /api/settlement/draft` ／ `POST /api/settlement/draft` | 下書きの取得 ／ `startSettlement` |
| `PUT /api/settlement/draft/steps/:step` | `updateSettlementStep`（ステップ 1〜3 の入力） |
| `POST /api/settlement/draft/complete` | `completeSettlement` |
| `POST /api/settlements/latest/undo` | `undoLastSettlement` |
| `PATCH /api/settlements/:id/transfers/:transferId` | `checkTransfer` |
| `GET /api/settlements` | `listSettlements` |
| `GET /api/statement` | `exportStatement`（サイクルを指定。任意の期間の指定は未対応） |
| `GET`・`PUT /api/plan` | `getPlan` ／ `updatePlan`（給料の見込みと枠の額を一括保存） |
| `POST /api/plan/preview` | `previewPlan`（編集中の値で試算。保存しない） |
| `GET`・`PUT /api/settings`、`/api/budget-boxes`、`/api/categories`、`/api/recurring-costs`、`/api/cards` | マスタの編集 |
| `POST`・`DELETE /api/push-subscriptions` | Web Push の購読（§7.8） |

### 7.1 契約の細部（`src/contract/`）

- **初回セットアップ（`POST /api/setup`）**：要件 §5.9 の 6 点を送る。`payday`・`defaultSalary`・`lunchDailyAmount`（昼ごはんの 1 日の目安額）・`otherCycleAmount`（それ以外の 1 サイクルあたりの額）・`firstCycleOtherAmount`（初回サイクルのそれ以外の額）・`balances`（5 つの場所の残高と、カードの名前と未払いの一覧。カードは 0〜10 件、名前は重複不可）である。
  - 1 回のバッチで、設定、予算の枠 2 つ（昼ごはん：`weekday`、それ以外：`period`）、カード、初回サイクルとその予算の枠を作る。初回サイクルの `opening_net_balance` は、送られた残高から求めた正味残高である。写した残高そのものは保存しない［schema §5.3］。
  - `firstCycleOtherAmount` の初期値（`floor(otherCycleAmount × 初回サイクルの日数 ÷ 30)`）は、画面が計算して入力欄に入れる。API は送られた値をそのまま使う。初回サイクルの日数は、今日から次回精算目安日の前日までである。
- **1か月の計画（`GET /api/plan`・`POST /api/plan/preview`・`PUT /api/plan`）**：
  - `GET /api/plan`：保存済みの値で計算した結果（`PlanResponse`）を返す。`salary`・`recurringCosts`（`total`・`includedCount`・`unestimatedVariables`・`occasional`）・`budgetBoxes`・`budgetBoxTotal`・`surplus`・`period`（`start`・`end`・`weekdays`）・`previousActual`（確定済み精算がなければ `null`）を含む［要件 §6］。
  - `recurringCosts.includedCount` は、毎サイクルの合計に数えた使用中の定期支出の件数である。毎月定額・まとめ払い積立・毎月変動を数え（目安額のない毎月変動も 0 円として含める）、不定期とアーカイブ済みは含めない。
  - `POST /api/plan/preview` と `PUT /api/plan` の要求は `{ defaultSalary, budgetBoxes: [{ id, amount }] }` とする（`amount` は、平日型なら 1 日の目安額、期間型ならサイクルあたりの額）。`POST /api/plan/preview` は DB を書き換えずに `GET /api/plan` と同じ形（`PlanResponse`）を返す。`PUT /api/plan` は給料の見込みとすべての枠の額を 1 回の書き込みでまとめて保存し、保存後の `PlanResponse`（`GET /api/plan` と同じ形）を返す。
  - 知らない枠 ID・重複した枠 ID・枠の送り忘れは、`PUT /api/budget-boxes` と同じく **400**（`InvalidRequest`）で拒む。定期支出または枠の合計が 1兆円を超えたときは **422**（`AboveTotalLimit`、`scope: "plan"`）を返す。一括保存の原子性と同時更新の扱いは **§7.2.4** にまとめる。
- **マスタの更新（`PUT /api/budget-boxes`・`PUT /api/categories`・`PUT /api/recurring-costs`・`PUT /api/cards`・`PUT /api/settings`）**：
  - `PUT /api/budget-boxes` は、すべての枠を `{ id, name, amount }` の一覧で送る（`amount` は、平日型なら 1 日の目安額、期間型ならサイクルあたりの額）。枠の追加・削除と型の変更は受け付けない［要件 §5.4］。新規の `id: null`、知らない ID、枠の送り忘れは **400**（`InvalidRequest`）で拒む。
  - `PUT /api/categories` は、各カテゴリに属する枠（`budgetBoxId`、必須）を送る。存在しない枠は **404**（`NotFound`、`budget_box`）で拒む。
  - `PUT /api/recurring-costs` は、各項目に引き落とし日（`chargeDay`、1〜31、必須）を送る。`annual_reserve` では、1 回の額（`chargeAmount`、1円〜1億円）、間隔（`intervalMonths`、2〜60 の整数）、基準の引き落とし月（`renewalMonth`、1〜12 の整数）、基準の引き落とし年（`renewalYear`、1900〜9999 の整数または `null`）を送る。`intervalMonths` が 12 の約数（2・3・4・6・12）のときは、`renewalYear` に `null` だけでなく年を入れて送っても契約で拒まず、`ReserveSchedule.of` が `null` にそろえて保存する（応答の `nextChargeMonth` をそのまま送り返す操作や、画面から年付きで送る操作を単純にするため）。範囲外の `intervalMonths`・`renewalYear` や、12 の約数でないのに `renewalYear` が `null` の入力は **400**（`InvalidRequest`）で拒む。
  - `PUT /api/categories`・`PUT /api/recurring-costs`・`PUT /api/cards` は、使っている（アーカイブしていない）項目の一覧を送る。配列の順が並び順になる。新規は `id: null`、アーカイブするときは `archived: true`、アーカイブ済みを戻すときは `archived: false` で送る。送らなかったアーカイブ済みの項目は変えない（物理削除はしない［schema §1.6］）。一方、使っている項目を送り忘れた場合は並び順が決まらないため 409 で拒み、同じ既存 ID を 2 回送った場合は 400（`InvalidRequest`）で拒む。1 回の送信上限は **100 件**（アーカイブ済みは送らなくてよいため、この枠を使わない）。カードは、`archived: true` でない項目を **10 件**までとし、超えたら **400**（`InvalidRequest`）で拒む［要件 §5.4、schema §7 A7］。
  - `GET` および `PUT` の応答はアーカイブ済みを含めて全件を並び順で返し、件数の上限は設けない。`GET`・`PUT /api/recurring-costs` の応答はサーバー基準の今日（`today`、`YYYY-MM-DD`、JST）と `recurringCosts` を返し、`annual_reserve` の各項目に計算済みの月割り積立額 `installment`（`ceil(1 回の額 ÷ N)`）、今日以降で最初の引き落とし日の年月 `nextChargeMonth`（`{ year, month } | null`）、およびその日付 `nextChargeDate`（`YYYY-MM-DD | null`。暦の上限を超える場合はどちらも `null`）を含める。`nextChargeMonth` の年と月をそのまま `renewalYear`・`renewalMonth` に送り返して保存しても、引き落とし月の並びは変わらない。あわせて、`GET /api/recurring-costs/markdown` は §4.3 の `renderRecurringCosts` で Markdown を返す。
  - `PUT /api/settings` はすべての項目を送る（部分更新はしない）。基本設定画面には給料の見込みの入力欄を置かないため、読み込んだ `defaultSalary` をそのまま含めて送る。
  - 同時更新の扱い、設定変更が反映されるタイミング、およびショートカット既定カテゴリとアーカイブの競合対策は、次の **§7.2** にまとめる。
- **ダッシュボードの取得（`GET /api/dashboard`）**：`buildDashboard`（§3.6）の結果に、サイクル ID・今日・サイクル開始日・次回精算目安日、各枠のマスタ上の現在の名前、および今のサイクルの「貯金から出した額」の合計（`fromSavingsTotal`、`boundedAmount`）を添えて返す。平日型の枠は、今日の残り（`today`、平日の `remaining` は 0 以上、平日でない日は `not_weekday`）・貯めた分（`carriedOver`、0 以上）・今日の超過（`overflowToday`、`{ fromBoxName, amount }` または `null`。引き先の枠名をサーバーが返すことで、引き先の規則を画面に重複させない）を返す。期間型の枠は、今週の枠（`weekAllowance`）・今週の枠の増減（`weekAllowanceChange`、`signedAmount | null`、目安日を過ぎた週は `null`）・今週の残り（`weekRemaining`）・サイクルの残り（`cycleRemaining`）に加え、平日型の超過で引いた合計（`overflowReceived`、0 以上）と 1日の目安（`dailyGuide`、0 以上、精算目安日の当日からは `null`）を返す。
- **支出の記録（`POST /api/expenses`）**：`amount`（0〜1億円）・`pointsUsed`（0〜1億円、省略時 0）・`categoryId`・`occurredOn`（省略時は今日）・`memo`・`fromSavings`（`boolean`、省略時は `false`）を送る。`amount + pointsUsed` が 0 なら **400**（`InvalidRequest`）で拒む［要件 §5.2］。応答には、記録した支出（`fromSavings` を含む）、その支出が属する枠の最新の状態（`GET /api/dashboard` の `boxes` の 1 要素と同じ `DashboardBox` 型）、および今のサイクルの `fromSavingsTotal`（`boundedAmount`）を入れる。画面はこの値を使って、記録直後のトーストを表示する［要件 §5.2、ui-design §6.3］。
- **部分更新の `PATCH`（`PATCH /api/expenses/:id`）**：送った項目（`fromSavings` を含む）だけを変更し、項目が 1 つもない空の本文（`{}`）は拒む。`memo` に `null` または空文字を送るとメモを消去する。支出額とポイントの扱いは §7.4 による。
- **ショートカット（`POST /api/shortcut/expenses`）**：必須は `amount` のみ。発生日（`occurredOn`）のキーは受け付けない（常に登録日［要件 §5.2］）。iOS ショートカットは変数が空でもキーを空文字で送る場合があるため、`category`・`memo`・`clientRequestId` の 3 項目は前後の空白を除いて空になる文字列を「省略（`null`）」として扱う（`category: ""` は既定カテゴリ、`memo`・`clientRequestId` の空文字は `null`）。契約は未知のキーを拒む（`z.strictObject`）ので、`paymentKind`・`pointsUsed`・`fromSavings` を送ると **400**（`InvalidRequest`）になる。記録時は常に `fromSavings: false` とする。応答は `{ expense, categoryName, duplicated }` で、新規登録は `201`（`duplicated: false`）、同じ `clientRequestId` の再送は `200`（`duplicated: true`）を返す。
  - **同一 `clientRequestId` の再送と並行送信**：初回セットアップの確認後（未完了は `409 NotSetUp`）、同じ `clientRequestId` の支出がすでにあれば、現在のカテゴリ状態や合計上限を再検証しない。サイクルをまたいでいても、最初に記録した支出とそのカテゴリの現在の名前を `200`（`duplicated: true`）で返す。並行して同じ ID が届いた場合も、検証失敗時の再確認と DB の `UNIQUE` 制約（競合時は挿入せず既存行を読み直す）により、支出と支出の変更回数を二重に増やさず同じ応答を返す。
  - **認証の分岐と検証**：Worker は `POST /api/shortcut/expenses` のメソッドとパスが完全一致する場合だけ、`Authorization: Bearer <TOKEN>`（RFC 6750 の `b64token` 形式）を Worker Secret `SHORTCUT_TOKEN` と照合する。同じパスの GET を含め、他の API リクエストには Access の JWT を求める。比較時は双方を SHA-256 で固定長のダイジェストに変換し、`crypto.subtle.timingSafeEqual` で定時間比較する。`SHORTCUT_TOKEN` が未設定・空文字・空白のみの場合は `401 Unauthorized` を返す。
- **精算の下書きと `preview`（`GET`・`POST /api/settlement/draft`、`PUT /api/settlement/draft/steps/:step`、`POST /api/settlements/latest/undo`）**：下書きの応答（`SettlementDraftResponse`）にステップ 4 の見込み表示用の `preview`（`{ kind: "ready", result, needsUnrecordedConfirmation, chargesToday }` または `{ kind: "not_ready", errors }`）を持たせる。`result`（完了済み精算の応答も同じ形）には `unreflectedCostTotal`・`fromSavingsTotal`（`boundedAmount`）・`savingsNet`（`signedAmount`）を含める。`preview` には予算の余り（`budgetLeftover`）を含めない（確定前の見込みには出さない［要件 §5.3-5］）。`preview` の計算では確認ダイアログ（低い変動費・同一給料期間・記録漏れ）は同意済みとみなす。実際の同意は確定（`POST /api/settlement/draft/complete`）の要求 `{ acknowledged: { lowVariable, samePayPeriod, unrecorded } }` で改めて求める。`POST /api/settlement/draft` と `POST /api/settlements/latest/undo` の要求本文は空のオブジェクト `{}` とする。下書きの作成・再開、マスタ変更の反映、再開位置、およびステップ保存の整合性保護は、**§7.3** にまとめる。
- **完了した精算の応答（`POST /api/settlement/draft/complete`・`GET /api/settlements`）**：確定直後の応答（`CompleteSettlementResponse`）と履歴一覧の各要素は `CompletedSettlement` を共有する。確定した入力・計算結果（`result`）・振替の一覧に加え、予算の余り `budgetLeftover`（`{ boxes: { budgetBoxId, name, leftover }[], unrecorded, total }`、金額はいずれも `signedAmount`）を持つ。ステップ 4 の見込みと共用する `result` には入れない。`unrecorded` は画面で符号計算をしないよう `result.unrecordedAmount` の符号を反転した額で返す。見出し（「予算の余り」／「予算の超過」）の出し分けは `total` の符号で足りるため、専用の区分フラグは持たない。`boxes` の名前はマスタ上の現在の名前を使い、過去の精算の枠ごとの内訳は読み出した時点のカテゴリと予算の枠の対応で集計する（§7.7.1）。
- **精算ステップ 1〜3 の入力（`PUT /api/settlement/draft/steps/:step`）**：パスパラメータ `:step` は入力のある `"1"`〜`"3"` のみ受け付ける。
  - ステップ 1：全項目（`salary`・`extraIncome`・`extraIncomeMemo`）を送る。
  - ステップ 2：行の並びを配列でまるごと送り（配列の順が並び順、上限 **200 件**。使用中の定期支出をすべて含める。同じ定期支出 ID は重複させない）、行の種類（`kind`: `recurring_cost`・`adhoc`）で判別する。定期支出の行（`recurring_cost`）の `amount` は、`{ entry: "master" }`（マスタの額に従う。`edited = false` となり、下書き再開時にマスタの変更で更新される。`variable` はマスタに額がないため未確定のまま）か、`{ entry: "manual", value }`（手で入れた額で確定。`edited = true` となり、下書き再開時にマスタが変わっても保つ）で送る。マスタの既定額と同じ額を手で入力した場合も「マスタに従う」と区別できる［schema §5.2 の `edited`］。`adhoc` は `name`・`amount` を必須とする。
  - ステップ 3：`main`・`debit`・`suica`・`paypay`・`cash`（どれも 0〜1億円）、`cards`（`{ cardId, unpaid }` の配列。`unpaid` は 0〜1億円）、および `unreflectedCostIds`（必須。まだ残高に反映されていない定期支出 ID の配列。重複不可、上限 **200 件**）を送る。カードの組はアーカイブしていないカードの組と一致させ、`unreflectedCostIds` は下書きの定期支出の行にある ID だけを受け付ける（§7.3.4）。
- **暦日とパス ID の範囲**：暦日（`YYYY-MM-DD`）は `PlainDate` と同じ `1900-01-01`〜`9999-12-31` の実在する日付のみを受け付け、`api` で `PlainDate` に変換する際に失敗しないようにする。パスの ID（`:id`・`:transferId`）は先頭が `0` でない 10 進数字のみを受け付けて 1 以上の安全な整数に変換する（`"01"`・`"1e3"`・空白つき等を拒む）。
- **文字数・件数の上限と文字列の扱い**：文字列は前後の空白を除いた（`trim`）うえで長さを数え（UTF-16 単位）、メモ・`clientRequestId` などの任意項目は空文字を `null` にそろえる。名前（予算の枠の名前・カテゴリ名・定期支出名・カード名・返済先名）は最大 **50 文字**、メモ・`clientRequestId` は最大 **200 文字**とする。Web Push 購読の `endpoint` は `https` のみで最大 **2,048 文字**、`keys.p256dh`・`keys.auth`（base64url）は最大 **200 文字**とする。配列の件数は、カテゴリ更新・定期支出更新・カード更新が **100 件**（カードは使用中 10 件まで）、精算ステップ 2 の行とステップ 3 の `unreflectedCostIds` が **200 件**、ステップ 3 とセットアップのカードが **10 件**を上限とする（家計の実運用で届かない値とし、巨大な入力だけを入口で拒む）。
- **明細の出力（`GET /api/statement`）**：クエリ `cycleId` でサイクルを 1 つ指定し、`200` で `{ markdown: string }` を返す。`markdown` はそのままコピーできる明細の本文である（§4.5）。`cycleId` はパスの ID と同じく、先頭が `0` でない 10 進数字だけを受け付ける。ほかのクエリを付けると `400`（`InvalidRequest`）で拒む。動作と失敗は **§7.6** にまとめる。
- **未対応の契約**：明細の出力で任意の期間を指定する形は、期間をまたぐ記録漏れの扱いが未決のため、まだ契約にない。

### 7.2 マスタ更新の動作（同時更新・反映時期・既定カテゴリの保護）

#### 7.2.1 一覧の同時更新（`PUT /api/budget-boxes`・`PUT /api/categories`・`PUT /api/recurring-costs`・`PUT /api/cards`）

予算の枠・カテゴリ・定期支出・カードのマスタは、どれも「項目を一覧でまとめて保存する」仕組みのため、**一覧を実際に書き換える場合**は同じ方法で同時更新の衝突を防ぐ。`PUT /api/plan` で枠の額を保存する場合も同じ版番号で衝突を防ぐ（§7.2.4）。

- **防ぐ事故**：2 つの更新リクエストが同時に走ったときに、変更が半端に混ざったり並び順が重複したりすること。
- **仕組み**：サーバーは 1 回のバッチで「現在の一覧」と「版番号（`settings.budget_box_revision`・`category_revision`・`recurring_cost_revision`・`card_revision`）」を同じ時点で読み取る。検証を通したあとの保存バッチの先頭で版番号を `+1` し、読み取りから保存までの間に別の更新が割り込んで版が進んでいれば、DB トリガー（schema §4.5）がバッチ全体を取り消す。この場合は何も書き込まず、**409**（`BudgetBoxesChanged`・`CategoriesChanged`・`RecurringCostsChanged`・`CardsChanged`）を返す。
  - **保存対象が 0 件のときの扱い**：`PUT /api/categories` は書き込む項目が 0 件なら DB の版を照合・更新せず最新の一覧を返す。ほかの 3 つにはこの分岐がなく、0 件の更新でも版を照合・更新する。
- **どこまで防げて、何は防げないか**：
  - **防げること**：サーバー上で並行した 2 つの保存の衝突。また、別タブで**使用中（アーカイブされていない）の新しい項目**が追加されたあとに古い画面から保存した場合も、使用中の項目の送り忘れとして **409**（`ActiveCategoryMissing`・`ActiveRecurringCostMissing`・`ActiveCardMissing`）で止まる。
  - **防げないこと（既知の限界）**：API の要求本文には「画面が一覧を読み込んだ時点の版番号」を含めていない。そのため、**リクエストがサーバーに届く前にすでに完了していた既存項目への変更**（例：別タブで家賃の金額だけを変えて保存したあとに、古い画面から同じ ID 一覧を保存する）や、アーカイブ済み項目の追加は衝突にならず、後から送った内容で保存される。個人利用のアプリであり契約を単純に保つため、この範囲は許容する。

#### 7.2.2 設定の更新と反映のタイミング（`PUT /api/settings`）

`PUT /api/settings` は全項目を `settings` へ保存する（部分更新はしない）。単一行の全置換であり版番号は持たないため、2 つの更新が同時に届いた場合は、後から確定した 1 回分が有効になる。

設定を保存すると、その値は次の機能から参照される。ダッシュボード（`GET /api/dashboard`）の再取得、1か月の計画（`GET /api/plan`・`POST /api/plan/preview`）の計算、カテゴリ更新（`PUT /api/categories`）での既定カテゴリ保護、ショートカット支出登録（`POST /api/shortcut/expenses`）での既定カテゴリ参照、精算下書き・ステップ API（`GET`・`POST /api/settlement/draft`、`PUT /api/settlement/draft/steps/:step`）での参照・見込み計算、精算の確定（`POST /api/settlement/draft/complete`）での配分と次サイクルへの反映、および通知の判定（Cron の `sendReminders`、§7.8）である。

| 設定項目 | 反映されるタイミング | 振る舞いと理由 |
| :--- | :--- | :--- |
| `payday`（給料日）<br/>`reminderOffsetDays`（精算目安日までの日数） | **即時**（ダッシュボード・1か月の計画の再取得に反映） | 今のサイクルの開始日（`cycles.started_at`）は変えず、最新の値から精算目安日と、期間型の枠の今週の枠・1日の目安を計算し直す。1か月の計画の平日を数える期間も新しい値で求め直す。平日型の枠のサイクルの額は、サイクルの開始時に決めた額のまま変えない［schema §4.2］。通知の目安日も、次の判定から新しい値で求める［schema §3.1.1］ |
| `shortcutDefaultCategoryId`（ショートカット既定カテゴリ） | **即時**（次のショートカット登録から） | カテゴリ省略時の補完で最新の設定を参照する。アーカイブ禁止の保護（§7.2.3）は保存直後から効く |
| `pushEnabled`（プッシュ通知の有効／無効） | **即時**（次の通知判定から） | 通知の要否を判定するときに最新の設定を参照する［schema §6.1］ |
| `defaultSalary`（給料の見込み） | **精算ステップ 1 の初期値**（1か月の計画では即時反映） | 精算ウィザードのステップ 1 の初期値および 1か月の計画の計算に参照する。確定済みの精算履歴は変わらない［schema §1.1・§3.1］ |
| `sweepRule`（配分ルール） | **精算確定時点の設定** | 下書き作成後に変更した場合も、精算を確定する時点の設定で配分と振替を計算する。確定済みの精算履歴は当時の結果を保つため変わらない［schema §1.1・§5.1］ |

予算の枠の額（`PUT /api/plan`・`PUT /api/budget-boxes`）は、**精算確定時点のマスタ → 次のサイクルから** 反映する。今のサイクルの `cycle_budget_boxes` は変えず、確定する時点のマスタから次のサイクルの枠を作る［要件 §5.4、schema §4.2］。枠の名前は、表示に使うだけなので即時に反映する。

たとえば、今のサイクルの途中で昼ごはんの 1 日の目安額を 600円から 700円に変えても、ダッシュボードの昼ごはんの残りは今のサイクルの額のまま変わらない。一方、給料日や精算目安日までの日数を変えると、今のサイクルの開始日は据え置いたまま、ダッシュボードの目安日と今週の枠・1日の目安だけがすぐに再計算される。

#### 7.2.3 ショートカット既定カテゴリとアーカイブの整合性

ショートカットの既定カテゴリ（`shortcutDefaultCategoryId`）に指定できるのは、存在して使用中（アーカイブされていない）のカテゴリか、`null`（未設定）だけとする。また、既定カテゴリに設定中のカテゴリはアーカイブできない［schema §8 Q5］。

「設定で既定に選ぶ更新」と「そのカテゴリをアーカイブする更新」が同時に届いても、アーカイブ済みのカテゴリが既定に残らないよう、書き込み時に DB トリガーでも双方から照合する［schema §4.5］。

| 操作と状況 | 失敗（`ApiError`） | 状態コード |
| :--- | :--- | :---: |
| `PUT /api/settings` で存在しないカテゴリ ID を指定した | `NotFound`（`resource: "category"`） | 404 |
| `PUT /api/settings` でアーカイブ済みのカテゴリ ID を指定した | `CategoryArchived` | 422 |
| `PUT /api/categories` で既定に設定中のカテゴリをアーカイブしようとした | `ShortcutDefaultCategoryArchived` | 422 |

#### 7.2.4 1か月の計画の一括保存と同時更新（`PUT /api/plan`）

`PUT /api/plan` は、給料の見込み（`settings.default_salary`）と、すべての予算の枠の額（`budget_boxes`）を 1 回の D1 バッチでまとめて保存する。

- **防ぐ事故**：給料の見込みと枠の額のうち片方だけが保存されて計画が半端にずれること。また、`PUT /api/plan` や `PUT /api/budget-boxes` の同時更新で変更が混ざること。
- **原子性と同時更新の仕組み**：サーバーは 1 回のバッチで現在の枠の一覧と `settings.budget_box_revision` を読み取る。検証を通したあとの保存バッチでは、版番号の `+1`・給料の見込みの更新・全枠の額の更新をまとめて実行する。読み取りから保存までの間に別の更新で版が進んでいれば、DB トリガー（schema §4.5）がバッチ全体を取り消す。このときは給料の見込みと枠の額のどちらも変えず、**409**（`BudgetBoxesChanged`）を返す。検証の失敗など他のエラーで失敗したときも、どちらも変わらない。
- **反映のタイミング**：保存した給料の見込みは次回の精算ステップ 1 の初期値になり、枠の額は次回の精算から適用される（§7.2.2）。進行中サイクルの予算の枠は変わらない［要件 §5.4］。

### 7.3 精算下書きとステップ保存の動作（作成・再開・マスタ反映・整合性保護）

この節は、精算下書きの作成・取得・再開（`GET`・`POST /api/settlement/draft`）と、ステップ 1〜3 の保存（`PUT /api/settlement/draft/steps/:step`）を定める。精算の確定と直近の取り消しは §7.5 にまとめる。初回セットアップが完了するまでは、認証と入力検証（パス・本文の契約チェック）を通った要求に対して **409**（`NotSetUp`）を返す（未認証は先に **401** `Unauthorized`、パス・本文の検証失敗は先に **400** `InvalidRequest` になる）。

#### 7.3.1 下書きの作成・取得・再開と初回精算の判定（`GET`・`POST /api/settlement/draft`）

| 観点 | `GET /api/settlement/draft` | `POST /api/settlement/draft` |
| :--- | :--- | :--- |
| 要求本文 | なし | 空のオブジェクト `{}` |
| 下書きがないとき | **404**（`NotFound`、`resource: "settlement_draft"`） | 新規作成（`currentStep = 1`・初期行を生成）して **200** |
| 下書きがあるとき | 再開用の応答を **200** で返す | 作り直さず再開用の応答を **200** で返す |
| DB への書き込み | なし | 新規作成時のみ |

- **同時作成と原子性**：`POST` で新規作成するときは、`settlements` への 1 行追加と初期の `settlement_cost_lines` の追加を 1 回の D1 バッチで実行する。初期行の挿入が失敗すればバッチ全体が取り消され、行のない下書きは残らない。同じサイクルに 2 件の `POST` が同時に届いた場合も、2 件目は `settlements.cycle_id` の `UNIQUE` 制約違反を受けて既存の下書き・行を上書きせずに抜け、読み直した既存の下書きを **200** で返す。
- **初回精算の判定（`isFirstSettlement`）とヒント**：
  - 完了済み（`status = 'completed'`）の精算が 1 件もなければ初回精算（`isFirstSettlement = true`）とみなす。初回精算では、前回実績を使う確認とヒント（低い変動費の確認・「今月請求の可能性あり」）を出さない［要件 §5.3-2］。
  - `step2.previousActuals` は直近の完了済み精算（`completed_at`・`id` の降順で 1 件）の実績から、再反映後の下書き行に含まれる `variable` 項目の ID だけを返す。`step2.occasionalHints` は前回 `0` 円だった使用中の `occasional` 項目、`step2.renewalReminders` は給料月（`payMonth(today, payday)`）が引き落とし月に当たる使用中の `annual_reserve` 項目を返す（1900 年 1 月の給料日より前など暦の下限で給料月を求められないときは空配列）。
- **ステップ 3 の応答**：`step3` には、写した残高（未入力なら `null`）と、次の 2 つの印を入れる。
  - `stale`：写したあとに支出が追加・修正・削除された（`BalancesStale`）
  - `cardsChanged`：写したあとにカードが追加・アーカイブされ、写すべきカードの組が変わった（`BalancesCardsChanged`）
  - あわせて、今写すべきカードの一覧（`activeCards`：アーカイブしていないカードの ID と名前）と、引き落とし日を過ぎたばかりの定期支出の一覧（`recentCharges`：`{ recurringCostId, name, chargedOn, amount, unreflected }[]`。`amount` の `null` は毎月変動の金額が未確定。算出条件は §3.3）を返す。
- **ステップ 4 の `preview`**：`ReadySettlement.validateForCompletion` に、確定する時点と同じ値（予算の枠のマスタから作った次のサイクルの枠と、`settings.sweepRule`）を渡して計算する。確認ダイアログ 3 点（低い変動費・同一給料期間・記録漏れ）は同意済みとみなす。`ready` のときは、記録漏れの確認が要るか（`needsUnrecordedConfirmation`）も返す。画面は、これで確定前に確認ダイアログを出す。
- **今日が引き落とし日に当たる定期支出（`preview.chargesToday`）**：`ready` のときは、`{ recurringCostId, name }[]` も返す。精算の計算は、今日が引き落とし日の項目を引き落とし済みとして扱う［要件 §6］。画面は、この一覧で、その引き落としが銀行アプリの残高に反映済みかを確定の前に確かめさせる［ui-design §6.6］。
  - 対象は、`preview` の計算に使うのと同じ下書きの行（マスタの最新値で作り直した後の行）である。ただし、ステップ 3 で「まだ反映されていない」と選ばれた行（`unreflected`）はすでに確認済みのため除く［要件 §5.3-2］。
  - 引き落とし日は `dayIn(今日の月, 引き落とし日)` で今日の日付にする（その月にない日は月末日）。
  - まとめ払い積立は、今日の年月が引き落とし月に当たるときだけ対象にする（§3.3 の引き落とし月の共通判定と同じ関数を使う）。毎月の項目（毎月定額・毎月変動・不定期）は、確定済みで今回の金額が 1 円以上の行だけを対象にする。0 円の行は引き落としがないためである。臨時固定費は引き落とし日を持たないので対象外である。
  - 今日が計算の期間（前回の精算日の翌日〜今日。初回はセットアップの日の翌日から）に入らないとき、つまり前回の精算日やセットアップの日が今日のときは、空の配列を返す。今日の引き落としは今回の計算に入らないためである。
  - 例：前回の精算日が 2027/2/28 で、今日が 2027/3/20 とする。引き落とし日 20 日の毎月定額（今回 5,000円）と、引き落とし日 20 日・2 か月ごと・基準の引き落とし月 2027年1月のまとめ払い積立（2027年3月が引き落とし月）は返す。引き落とし日 20 日でも、2 か月ごと・基準の引き落とし月 2027年2月のまとめ払い積立、今回 0 円の不定期、およびステップ 3 で未反映と選んだ項目は返さない。
  - 例：引き落とし日 31 日の毎月定額は、11 月なら 11/30 に返し、12/1 には返さない。
  - この確認の同意は、確定の要求（`acknowledged`）に含めず、サーバーでは検証しない。

#### 7.3.2 再開時のマスタ反映と、DB へ保存するタイミング

- **防ぐ事故**：下書きを途中で止めたあとに定期支出マスタを追加・変更・アーカイブしても、再開時に古い固定費のまま精算してしまわないようにする。一方で、利用者が手で直した金額までマスタで上書きして消さない。
- **読み取りと書き込みの分離**：`GET /api/settlement/draft` と既存下書きへの `POST /api/settlement/draft` は、読み取った行へメモリ上で `refreshCostLines` を適用した結果を応答と `preview` に使うだけで、DB（`settlement_cost_lines`）は書き換えない。DB の行が置き換わるのは `PUT /api/settlement/draft/steps/2` を保存したときだけであり、ステップ 1・3 の保存では行に触れない。

| 下書きの行・マスタの状態 | 再開時の扱い（応答・`preview`） | 具体例 |
| :--- | :--- | :--- |
| 未確定の行、または `edited = false` のマスタ由来行（マスタで使用中） | 最新のマスタ値で `initialCostLine` により再生成する（名称・区分・引き落とし日・金額を更新） | 家賃を 60,000円から 62,000円へ変えると、`edited = false` の行は 62,000円に更新される |
| 未確定の行、または `edited = false` のマスタ由来行（マスタでアーカイブ済み） | 下書きの応答から除外する | 解約したサブスクをマスタでアーカイブすると、再開時の行一覧から消える |
| `confirmed` かつ `edited = true` の行 | マスタの変更やアーカイブがあっても、そのまま維持する（既定額と同額を手入力した行も含む） | 家賃を `{ entry: "manual", value: 60000 }` で保存したあとマスタを 62,000円へ変えたりアーカイブしたりしても、60,000円のまま残る |
| マスタにある使用中の定期支出で、下書きにまだない項目 | `initialCostLine` で末尾へ追加する | 下書き作成後に追加した定期支出（電気代など）が末尾に現れる |
| 臨時固定費（`adhoc`） | そのまま維持する | ステップ 2 で追加した臨時固定費は消えない |

- **ステップ 2 再保存時のアーカイブ済み手入力行と `{ entry: "master" }` の扱い**：
  - すでに下書きへ `confirmed` かつ `edited = true` として保存済みの定期支出行は、その後マスタでアーカイブされていても、`{ entry: "manual", value }` での上書き保存を受け付ける（保存済みの出どころ・名称・引き落とし日を保ったまま金額を更新する）。
  - 使用中の定期支出を `{ entry: "master" }` で送ると、その時点のマスタに従う行（`initialCostLine`、`edited = false`。`variable` は未確定）へ戻る。一方、存在しない ID、未手入力のアーカイブ済み ID、またはアーカイブ済みの手入力行に対して `{ entry: "master" }` を送った場合は **404**（`NotFound`、`resource: "recurring_cost"`）で拒む。

#### 7.3.3 再開位置（`currentStep`）の進め方

- 下書きは `currentStep = 1` で開始する。ステップ 1〜3（`N`）の保存に成功するたび、DB 上で `max(current_step, N + 1)` へ更新する。ステップ 3 を保存すると、再開位置はステップ 4（見込みの確認）になる。
- 後ろのステップへ進んだあとに手前のステップをやり直しても、再開位置は戻らない（例：ステップ 3 まで保存して `currentStep = 4` になったあとにステップ 2 を修正保存しても、`currentStep` は `4` のまま）。反対に、ステップ 1 から直接ステップ 3 を保存した場合は他のステップの入力を変えずに `currentStep = 4` へ進む。
- `currentStep` はウィザードの再開位置の目安であり、全入力の充足や最新性は保証しない。確認ダイアログの同意を除く入力不足・上限超過・陳腐化の判断には、`preview`（`ready`／`not_ready`）と `step3.stale`・`step3.cardsChanged` を使う。
- `preview.kind === "ready"` は、3 種の確認ダイアログを同意済みとみなした見込み計算の結果であり、確定できるかどうかそのものではない。実際の確定では、開始時の `samePayPeriod`、低い変動費の警告、記録漏れの確認の要否を踏まえて確定要求の `acknowledged` を送る。未同意があれば、確定 API（§7.5）が **409**（`SettlementNotReady`）で返す。

#### 7.3.4 ステップ 1〜3 の保存時の検証と整合性保護（`PUT /api/settlement/draft/steps/:step`）

共通の前提として、下書きが存在しない状態、または更新対象のサイクル・下書きが保存時点で消えていた（別サイクルへ移っていた）場合は、何も書き込まず **404**（`NotFound`、`resource: "settlement_draft"`）を返す。各ステップの保存は、他ステップの入力列を上書きしない。

| ステップ | 保存内容と整合性保護 | 主な失敗と状態コード |
| :--- | :--- | :--- |
| ステップ 1 | `salary`・`extraIncome`・`extraIncomeMemo` を保存する。 | 形・範囲の不備は **400**（`InvalidRequest`） |
| ステップ 2 | 送信した行配列の順で `settlement_cost_lines` を 1 バッチで置き換える（`json_each` により 200 行を 1 クエリで挿入し D1 のバインド変数上限に収める）。同じ `recurringCostId` の重複・使用中の定期支出の送り忘れは保存せず拒む。確定済み行の合計が 1兆円を超える場合も拒む。 | 上限 200 件超過や形不備・定期支出 ID 重複・使用中項目の不足（`path: ["lines"]`）は **400**（`InvalidRequest`）／不明な定期支出 ID は **404**（`NotFound`、`recurring_cost`）／合計の上限超過は **422**（`AboveTotalLimit`、`step2`） |
| ステップ 3 | 5 つの場所の残高とカードごとの未払いで `settlement_balances` を、未反映と選んだ定期支出 ID で `settlement_unreflected_costs` を 1 バッチで置き換え、同じバッチで保存時点の `cycles.expense_change_count` を `balances_change_count` に写す［schema §5.3・§5.3.1］。送ったカードの組がアーカイブしていないカードの組と一致しない場合や、`unreflectedCostIds` に再反映後の下書きの定期支出の行にない ID が含まれる場合は保存しない。保存後に支出が追加・修正・削除されると DB トリガーで変更回数が進み、以後の読み取りでは `step3.stale = true`（`preview` に `BalancesStale`）になる。 | 形・範囲の不備・同じカードの重複・`unreflectedCostIds` の重複や上限 200 件超過は **400**（`InvalidRequest`）／下書きの定期支出の行にない ID は **404**（`NotFound`、`recurring_cost`）／カードの組の食い違いは **409**（`CardSetChanged`） |

- **どこまで防げて、何は防げないか**：
  - **防げること**：ステップ 3 で残高を写したあとに、別経路（ショートカット等）から支出が入ったまま古い残高で確定する事故。変更回数の照合で、陳腐化として検知する。カードの追加・アーカイブで、写すべきカードが変わった場合も検知する。
  - **防げないこと（既知の境界）**：ステップ 3 の要求本文には画面が読んだ時点の変更回数を含めないため、ステップ 3 の画面表示から保存までの間に起きた支出の変更は、保存時点の最新回数と組になって保存される（保存**後**の変更は `stale` で検知する）。確定直前の最終防衛線は、確定バッチの照合とトリガーである（§7.5.1）。

### 7.4 支出の一覧・修正・削除（`/api/expenses`）

この節は、支出を後から見直す API の動作を定める。対象は今のサイクル（開いているサイクル）の明細だけである。閉じたサイクルの明細は、ID が実在していても見つからないものとして扱う（コーディネーター判断。Issue #65 に記録）。過去のサイクルの明細を閲覧する API は、画面の実装で必要になったときに足す。

| 操作 | 成功時の応答 | 主な失敗と状態コード |
| :--- | :--- | :--- |
| `GET /api/expenses` | **200** `{ expenses }` | ― |
| `PATCH /api/expenses/:id` | **200** 修正後の支出 | 不在・閉じたサイクルの ID は **404**（`NotFound`、`expense`）／存在しないカテゴリは **404**（`NotFound`、`category`）／別のアーカイブ済みカテゴリへの付け替えは **422**（`CategoryArchived`）／発生日の範囲外は **422**（`OccurredOnOutOfRange`）／修正後の支出額とポイントがどちらも 0 は **422**（`NothingSpent`）／合計の上限超過は **422**（`AboveTotalLimit`、`cycle_expenses`・`week_expenses`） |
| `DELETE /api/expenses/:id` | **204**（本文なし） | 不在・閉じたサイクルの ID は **404**（`NotFound`、`expense`） |

どの操作も、初回セットアップ前は **409**（`NotSetUp`）、形の誤りは **400**（`InvalidRequest`）になる。

- **一覧の並び**：発生日の新しい順で、同じ日は ID の大きい順とする［ui-design §6.4］。
- **修正の照合**：修正後の値で、発生日の範囲と合計の上限をもう一度確かめる。合計は、元の明細の支出額を除いてから修正後の支出額を足して求める。暦週の合計（`week_expenses`）は、修正後の発生日が属する週で数える。元の明細と同じ週なら元の支出額を除き、別の週へ動かすなら除かない。
- **支出額とポイント**：`amount` と `pointsUsed` は片方だけを送ってもよい。送らなかった方は元の値を使い、修正後の 2 つの合計が 0 なら `NothingSpent` で拒む。1 つの要求の中で両方を 0 にした場合は、契約で **400**（`InvalidRequest`）になる。
- **カテゴリを変えない修正**：`categoryId` を省略したとき、または元と同じ ID を送ったときは、元のカテゴリのまま保つ。元のカテゴリがその後アーカイブされていても、金額やメモなどほかの項目は直せる。拒むのは、別のアーカイブ済みカテゴリへの付け替えだけである。
- **精算の陳腐化との関係**：支出を追加・修正・削除する（`fromSavings` のオン・オフを切り替える修正も含む）と、schema §4.4 のトリガーが支出の変更回数を進める。そのため、精算ステップ 3 で残高を写したあとに修正すると、写した残高が陳腐化（`stale`）する（§7.3.4）。

### 7.5 精算の確定と直近の取り消し（`POST /api/settlement/draft/complete`・`POST /api/settlements/latest/undo`）

この節は、精算を確定して次のサイクルへ進める操作と、それを 1 回だけ取り消す操作の動作を定める。どちらも、初回セットアップ前は **409**（`NotSetUp`）、要求本文の形の誤りは **400**（`InvalidRequest`）になる。

#### 7.5.1 確定（`POST /api/settlement/draft/complete`）

要求本文は `{ acknowledged: { lowVariable, samePayPeriod, unrecorded } }` である（§7.1）。確定は次の順に進む。

1. 下書きと、計算に使うマスタ・設定・支出の合計・前回の精算（正味残高・チェック済みの振替・まとめ払い積立の差し引き履歴）を読む。下書きの定期支出の行には、再開時と同じく最新のマスタを反映する（§7.3.2）。
2. 次のサイクルの予算の枠を、確定する時点の予算の枠のマスタから作る（`cycleBudgetBox`。開始日は今日、目安日は今日を開始日として求めた次回精算目安日）。
3. `ReadySettlement.validateForCompletion` で確定の条件を確かめる。配分ルールには、確定する時点の `settings.sweepRule` を使う（§7.2.2）。
4. 計算した結果を、1 回の D1 バッチで書き込む。

バッチでは、今のサイクルを閉じ、振替の行（`settlement_transfers`）を作り、次のサイクルと、その予算の枠（`cycle_budget_boxes`）を作り、精算を完了にする。次のサイクルの `opening_net_balance` には、計算した正味残高を入れる。振替額が 0 円の項目は行を作らない（§1.3）。精算の明細行には、マスタを反映した時点の値を保存し直す。完了した精算の再開位置（`current_step`）は 5 になる。

成功すると **200** で、完了した精算（`CompleteSettlementResponse`）を返す。応答には、確定した入力（写した残高を含む）・計算結果・振替の一覧（どれも未チェック）が入る。

| 状況 | 失敗（`ApiError`） | 状態コード |
| :--- | :--- | :---: |
| 下書きがない | `NotFound`（`resource: "settlement_draft"`） | 404 |
| 確定の条件を満たさない（入力不足・陳腐化・確認ダイアログの未同意など） | `SettlementNotReady`（`errors` に理由をすべて入れる） | 409 ／ 422（§8） |
| 検証から書き込みまでの間に、別の書き込みが割り込んだ | `CompleteConflict` | 409 |

**割り込みの検知**：手順 1 で読んだ内容が、書き込みの時点でも変わっていないことを、バッチの中で確かめる。食い違えばバッチ全体が取り消され、何も書かれない。別のリクエストが下書きや設定を編集したのに、古い計算結果で上書きしてしまう事故を防ぐためである。照合するのは次の 2 種類である。

- **バッチの条件で照合するもの**：下書きがまだ `draft` で、サイクルが開いていること。下書きの明細行・ステップ 1・3 の入力（写した残高と未反映の選択 `settlement_unreflected_costs`）が、読んだときと同じであること。マスタの版（`settings.recurring_cost_revision`・`budget_box_revision`・`card_revision`）と、計算に使う設定（給料日・精算目安日までの日数・配分ルール）が、読んだときと同じであること。前回の精算の振替のチェック状態が、読んだときと同じであること。
- **DB トリガーで照合するもの**：支出の変更回数が、ステップ 3 で残高を写したときと同じであること［schema §4.5］。ショートカットから支出が割り込んだ場合が、これに当たる。

#### 7.5.2 直近の取り消し（`POST /api/settlements/latest/undo`）

要求本文は空のオブジェクト `{}` である。取り消せるのは、完了した精算のうち最も新しいもの 1 件だけで、次のサイクルに支出がないときに限る［要件 §5.3-5］。

取り消しは、schema §5.5 の手順を 1 回の D1 バッチで行う。精算は下書きに戻り、再開位置（`current_step`）は 4（見込みの確認）になる。給料・写した残高・未反映の選択などの入力と、精算の明細行は残す。振替の行とそのチェック状態は消える。

成功すると **200** で、下書きに戻った精算を、下書きの取得（`GET /api/settlement/draft`）と同じ形（`SettlementDraftResponse`）で返す。

| 状況 | 失敗（`ApiError`） | 状態コード |
| :--- | :--- | :---: |
| 完了した精算が 1 件もない | `NotLatest` | 409 |
| 次のサイクルに支出がある | `NextCycleNotEmpty` | 409 |
| 判定から書き込みまでの間に、次のサイクルへ支出などが割り込んだ | `UndoConflict` | 409 |

### 7.6 明細の出力（`GET /api/statement`）

この節は、1 サイクル分の明細を Markdown で取り出す API の動作を定める。指定できるのは、開いているサイクルと閉じたサイクルのどちらでもよい。本文の組み立ては §4.5 の `renderStatement` が行う。

- **合計と貯金から出した額**：末尾の `## 合計` には「普段の支出」を常に出す。精算が完了したサイクルで記録漏れが 0 円でないときは「記録漏れ」を加え、未精算のサイクルでは出さない。「貯金から出す」の印を付けた支出は明細に「貯金から」を併記し、カテゴリ別合計と「普段の支出」から除く。その支出額の合計が 1 円以上なら、カテゴリ別合計の見出しに「（貯金から出した分を除く）」を添え、`## 合計` に「貯金から出した額」を載せる。「記録漏れ」か「貯金から出した額」が出るときは、最後に「使った額の全部」も載せる（§4.5）。
- **失敗**：初回セットアップ前は **409**（`NotSetUp`）、クエリの誤り（`cycleId` の欠落・形の誤り・余分なクエリ）は **400**（`InvalidRequest`）、存在しないサイクルは **404**（`NotFound`、`resource: "cycle"`）になる。

### 7.7 精算の履歴と振替チェック（`GET /api/settlements`・`PATCH /api/settlements/:id/transfers/:transferId`）

この節は、確定した精算を見返す API と、振替を銀行アプリで実行したかどうかを記録する API の動作を定める［要件 §5.3-5・§5.6］。どちらも、初回セットアップ前は **409**（`NotSetUp`）を返す（§7）。

#### 7.7.1 履歴の一覧（`GET /api/settlements`）

確定した精算をすべて、`200` で `{ settlements, fromSavingsTotal }` として返す。下書きの精算は含めない。直近の取り消しで下書きに戻した精算も、履歴から消える。`fromSavingsTotal`（`nonNegativeAmount`）は、使い始めてからの「貯金から出した額」の全サイクル累計であり、進行中の今のサイクルの分も含める［要件 §5.6］。

- **並び**：確定日時（`completed_at`）の新しい順で、同じ日時なら ID の大きい順とする。先頭の精算は、直近の取り消し（§7.5.2）の対象と同じになる。
- **中身**：各精算は、確定した入力（写した残高を含む）・計算結果・振替の一覧に加え、予算の余り（`budgetLeftover`：`boxes`・`unrecorded`・`total`）を持つ。形は確定の応答（`CompleteSettlementResponse`）と同じである。定期支出の行は確定した行だけを、振替は確定したときの並び順で返す。各振替には ID と、実行した時刻（`checkedAt`、未実行なら `null`）が入る。振替が 0 件の精算も履歴に含める。
- **値の出どころ**：確定時に保存した列はそのまま返し、今の設定やマスタからは計算し直さない［schema §1.1・§5.1］。DB に列を持たない値のうち、`result.fromSavingsTotal` は対象サイクルの `from_savings = 1` の支出合計から集計し、`result.unreflectedCostTotal`・`result.mainRemaining`・`result.sweepReduction`・`result.savingsNet` は `restoreDerivedTotals` で求め直す（閉じたサイクルの支出は変わらないため、確定時と一致する）。`budgetLeftover` も DB に列を持たず、対象サイクルの `cycle_budget_boxes`（サイクルの枠の額）、印のない支出（`from_savings = 0`）、および保存済みの `unrecorded_amount` から、`budgetLeftover` 関数で読み出し時に算出する［要件 §6］。確定時と履歴一覧で同じ SQL と関数を共有するため、2 つの画面で値がずれない。枠の並び順と名前はマスタ上の現在の値を使い、枠ごとの支出は読み出した時点の「カテゴリがどの枠に属するか」で集計する。そのため、あとからカテゴリの枠を変えると過去の精算の枠ごとの内訳も動くが、余りの合計は変わらない。精算・定期支出の行・振替・サイクルごとの枠と支出の集計は、1 回の読み取りバッチでそろえて読む。
- **件数**：上限もページ分けもない。契約に、続きの位置を示す項目がないためである。

#### 7.7.2 振替のチェック（`PATCH /api/settlements/:id/transfers/:transferId`）

要求本文は `{ checked: boolean }` である。`true` で実行済みにし、`false` で未実行に戻す。成功すると `200` で、更新後の振替を返す。

- **実行した時刻**：`true` を送ると、`checkedAt` に今の時刻を入れる。すでに実行済みの振替に `true` を送り直しても、最初の時刻を保つ。同じ操作を再送しただけで、実行した時刻が変わらないようにするためである。`false` を送ると `null` に戻す。
- **対象の照合**：精算が確定済みであることと、振替がその精算に属することを、更新と同じ D1 バッチで確かめる。

| 状況 | 失敗（`ApiError`） | 状態コード |
| :--- | :--- | :---: |
| パスの ID や本文の形が契約に合わない | `InvalidRequest` | 400 |
| 初回セットアップが完了していない | `NotSetUp` | 409 |
| 精算が存在しない、または下書き（取り消して下書きに戻った精算を含む） | `NotFound`（`resource: "settlement"`） | 404 |
| 確定した精算はあるが、指定した振替がその精算に属さない、または存在しない | `NotFound`（`resource: "transfer"`） | 404 |

### 7.8 通知（Web Push の購読と精算リマインダー）

この節は、端末の購読を登録・削除する API と、Cron で精算リマインダーを送る処理の動作を定める［要件 §5.8］。配信の時刻と VAPID 鍵の登録手順は、[自動デプロイ手順書](deployment.md) にある。

#### 7.8.1 購読の登録と削除（`POST`・`DELETE /api/push-subscriptions`）

| 操作 | 要求本文 | 成功時の応答 |
| :--- | :--- | :--- |
| `POST /api/push-subscriptions` | ブラウザの `PushSubscription.toJSON()` の形（`endpoint`・`keys.p256dh`・`keys.auth`。`expirationTime` は受け付けるが保存しない） | **204**（本文なし） |
| `DELETE /api/push-subscriptions` | `{ endpoint }` | **204**（本文なし） |

- **同じ端末の再登録**：同じ `endpoint` を `POST` し直すと、行を増やさずに鍵（`p256dh`・`auth`）だけを新しい値に置き換える。
- **削除**：指定した `endpoint` の行を消す。登録されていない `endpoint` を指定しても **204** を返す。
- **失敗**：初回セットアップ前は **409**（`NotSetUp`）、本文の形の誤り（`https` でない `endpoint`、base64url でない鍵、長さの上限超過［§7.1］など）は **400**（`InvalidRequest`）になる。

#### 7.8.2 精算リマインダーの配信（`sendReminders`）

Worker の Cron（`scheduled`）が 1 日に 1 回 `sendReminders` を呼ぶ。今日の日付には、実際に動いた時刻ではなく、Cron が予定していた時刻（`event.scheduledTime`）の JST の日付を使う。

送るかどうかは、次の順に決める。

1. 初回セットアップ前か、`settings.pushEnabled` が無効なら、何もしない。
2. 開いているサイクルの開始日と、最新の `payday`・`reminderOffsetDays` から、精算目安日を求める［schema §3.1.1］。
3. 振り返りの対象のサイクルを決める。対象になるのは、次の 2 つである。
   - 直近に確定した精算のサイクル。確定日の翌日以降なら対象になる。Cron が止まっていて確定日の翌日に動かなかった場合も、次に動いた日に送る。
   - 今日が目安日の翌日なら、開いているサイクル（まだ精算していないサイクル）。
4. 今日が目安日でなく、振り返りの対象もなければ、何もしない。
5. 登録されている購読ごとに、次の文を集めて 1 つにつなげ、送る。
   - 今日が目安日なら、「精算の目安日です。」
   - 振り返りの対象のサイクルについて、その購読への送信を確保できたら、「昨日の振り返りをしましょう。」

精算を確定すると新しいサイクルが開くので、目安日も新しいサイクルの開始日から求め直す。そのため、精算を済ませたサイクルの目安日には通知しない［要件 §5.8］。

**振り返りは、1 つのサイクルにつき購読ごとに 1 回だけ送る。** 配信の記録は、サイクルと購読の組ごとに持つ［schema §6.2］。

- **配信先の固定**：あるサイクルの振り返りを初めて判定したとき、そのとき登録されている購読を配信先として固定する。あとから登録した購読には、そのサイクルの振り返りを送らない。
- **送信の確保**：送る前に、その購読への送信を確保する。確保できなかった購読（すでに送った、または並行して動いている別の判定が確保した）には送らない。
- **目安日の翌日と確定の翌日**：どちらも同じサイクルの記録を使う。目安日の翌日に振り返りを送ったあとでそのサイクルを精算しても、確定の翌日にもう一度送ることはない。
- **対象の範囲**：振り返りの対象になる確定済みの精算は、直近の 1 件だけである。Cron が精算 2 回分以上止まっていた場合、古い精算の振り返りは送らない。
- **配信記録を持つ前の精算**：マイグレーション 0006 を適用した日（JST）より前に、確定の翌日を過ぎた精算には、振り返りをさかのぼって送らない［schema §6.2］。
- **厳密さの限界**：プッシュサービスへの送信と D1 の更新は、1 つのトランザクションにできない。そのため、確保したあと送る前に処理が止まると、その振り返りは届かない。プッシュサービスが受け付けたあとで応答が失われると、一時的な失敗として送り直し、2 回届くことがある［schema §7 A6］。

目安日の通知には、送信の記録を持たない。送るかどうかは、毎回その日の状態から計算する。

送信の結果は、購読ごとに次のように扱う。1 つの購読の失敗で、ほかの購読への送信は止まらない。

| 結果 | 扱い |
| :--- | :--- |
| 成功 | 振り返りの送信は済んだものとする |
| 恒久的な失敗：プッシュサービスが **404**・**410**（購読が無効）を返した。または購読の鍵の形が不正（`p256dh` が 65 バイトの非圧縮の P-256 点でない、`auth` が 16 バイトでない、base64url として読めない、など） | 送信に使った鍵と一致する行だけを削除する。送信中に同じ `endpoint` が新しい鍵で登録し直されていれば、その行は残る。削除した購読の配信記録も消える。鍵の形が不正な場合は、プッシュサービスへ送る前に判定する |
| 一時的な失敗：5xx、通信の失敗、VAPID の設定がない、など | 購読を残し、振り返りの確保を戻す。そのサイクルが振り返りの対象である間は、次の判定で送り直す。すべての購読を試したあと、Cron の実行を失敗として終える（Cloudflare のログに残る） |

## 8. 失敗から HTTP 応答への対応

`api` は、失敗の種類ごとに HTTP の状態コードと、画面が戻るべきステップを決める。対応は `default` なしの `switch` で書き、失敗の種類を足したときに書き漏れが lint エラーになるようにする。失敗の応答の本文はすべて `{ error: { type, ... } }`（`ErrorResponse`）の形にそろえる。

金額や件数などの上限超過は、判定できる場所によって状態コードを分ける。

- **1 つの項目の値だけで決まる上限**（入力の上限 1億円、文字数・件数の上限、1 つの要求の中で支出額とポイントがどちらも 0 の支出など）は、`contract` の Zod 検証で拒んで **400（`InvalidRequest`）** にする［coding-guide §4.6］。
- **すでに記録した値との合計で決まる上限**（1 サイクルの日次支出 `cycle_expenses`、サイクルをまたぐ暦週［月〜日、発生日で数える］の日次支出 `week_expenses`、予算マスタの確定額 `master`、精算ステップ 2 の行 `step2`、1か月の計画の定期支出・枠の合計 `plan`）は、**422（`AboveTotalLimit`、`scope` に `TotalLimitScope` を入れる。精算確定時の行合計超過は `SettlementNotReady` 内の `CostTotalOutOfRange`）** に限る。

| 失敗（`ApiError`） | 状態コード | 起きる場面（主な原因） | 画面の扱い |
| :--- | :---: | :--- | :--- |
| `InvalidRequest`（`issues` 付き） | 400 | 入力の形や項目の範囲が契約に合わない（Zod 検証失敗、JSON として読めない本文、1 項目だけで決まる金額上限［1億円］や文字数・件数の上限超過、支出額とポイントがどちらも 0、マスタ更新での既存 ID の重複、予算の枠や 1か月の計画での不明・重複・不足の枠 ID、まとめ払い積立の間隔の範囲外・12 の約数でない間隔での年欠落、使用中のカードが 10 件超、精算ステップ 2 での定期支出 ID の重複・使用中項目の不足、ステップ 3 でのカードや `unreflectedCostIds` の重複・件数超過） | 入力欄にエラーを出す |
| `Unauthorized` | 401 | Access の JWT、またはショートカットのトークンが無い・誤り | 再読み込み・再認証を促す |
| `NotFound`（`resource` 付き） | 404 | 対象が存在しない（`expense`・`budget_box`・`category`・`recurring_cost`・`card`・`settlement_draft`・`settlement`・`transfer`・`push_subscription`・`cycle`。支出の修正・削除で閉じたサイクルの ID を指定した場合、明細の出力で存在しないサイクルを指定した場合、ショートカットで存在しないカテゴリ名を指定した場合の `CategoryNotFound`、定期支出・カードのマスタの不明な ID、カテゴリ更新で存在しない予算の枠、設定の既定カテゴリに存在しない ID、精算下書き未作成時の取得・更新・確定、ステップ 2 での不明・未手入力アーカイブ済み定期支出 ID、ステップ 3 の `unreflectedCostIds` に下書きの定期支出の行にない ID を指定した場合を含む） | 対象が見つからない旨を示し、最新の一覧を読み直す |
| `OccurredOnOutOfRange`（`earliest`・`latest` 付き） | 422 | 発生日が現サイクルの開始日〜当日の外 | 指定可能な日付範囲を表示する |
| `NotSetUp` | 409 | 初回セットアップが未完了 | 初回セットアップ画面へ遷移させる |
| `AlreadySetUp` | 409 | 初回セットアップがすでに完了している | 通常画面へ戻す（再読み込み） |
| `DefaultCategoryNotSet` | 422 | ショートカットでカテゴリを省略したが、既定カテゴリが未設定 | 初期設定で既定カテゴリを選ぶよう促す |
| `CategoryArchived` | 422 | アーカイブ済みのカテゴリを指定した（支出の記録、支出の修正での別のカテゴリへの付け替え、ショートカットの既定カテゴリの設定を含む） | アーカイブ済みのカテゴリは指定できないことを示す |
| `CategoryNameDuplicated`（`name` 付き） | 422 | カテゴリ名が他のカテゴリ（送らなかったアーカイブ済みを含む）と重複している | 重複した名前を示し、別の名前に変更してもらう |
| `ActiveCategoryMissing`（`categoryId` 付き） | 409 | カテゴリ更新で、使用中のカテゴリが送られていない（画面の一覧が古い） | 最新の一覧を読み直すよう促す |
| `CategoriesChanged` | 409 | カテゴリ更新の検証後に、別の更新が先に確定した | 最新の一覧を読み直すよう促す |
| `ActiveRecurringCostMissing`（`recurringCostId` 付き） | 409 | 定期支出更新で、使用中の項目が送られていない（画面の一覧が古い） | 最新の一覧を読み直すよう促す |
| `RecurringCostsChanged` | 409 | 定期支出更新の検証後に、別の更新が先に確定した | 最新の一覧を読み直すよう促す |
| `BudgetBoxesChanged` | 409 | 1か月の計画または予算の枠の更新の検証後に、別の更新が先に確定した | 最新の状態を読み直すよう促す |
| `ActiveCardMissing`（`cardId` 付き）・`CardsChanged` | 409 | カード更新で、使用中のカードが送られていない、または検証後に別の更新が先に確定した | 最新の一覧を読み直すよう促す |
| `CardNameDuplicated`（`name` 付き） | 422 | カード名が他のカード（送らなかったアーカイブ済みを含む）と重複している | 重複した名前を示し、別の名前に変更してもらう |
| `CardSetChanged` | 409 | 精算ステップ 3 で送ったカードの組が、今の使用中のカードの組と一致しない | ステップ 3 を読み直し、カードの欄を最新にする |
| `NothingSpent` | 422 | 支出の修正で、修正後の支出額とポイントがどちらも 0 になる | 金額かポイントを入れるよう示す |
| `ShortcutDefaultCategoryArchived` | 422 | ショートカットの既定カテゴリに設定中のカテゴリをアーカイブしようとした［schema §8 Q5］ | 先に設定画面で既定カテゴリを変更または解除するよう促す |
| `AboveTotalLimit`（`scope` 付き） | 422 | 既存データとの合計が 1兆円を超える（`scope`：`cycle_expenses`・`week_expenses`・`master`・`step2`・`plan`） | どの上限を超えたかを示し、その入力を受け付けない（既存データは変えない［要件 §6 合計の上限］） |
| `SettlementNotReady`（`errors` に `CompletionError` を 1 件以上） | 409 ／ 422 | 精算の確定条件を満たしていない（理由はすべて返す） | 含まれる理由に応じて該当ステップへ戻す・確認ダイアログを出す（下の内訳を参照） |
| `NotLatest`・`NextCycleNotEmpty` | 409 | 取り消せる完了済みの精算がない、または次のサイクルに支出がある（§7.5.2） | 取り消せない理由を表示する |
| `CompleteConflict`・`UndoConflict` | 409 | 精算の確定・取り消しの検証から書き込みまでの間に、別の書き込みが割り込んだ（確定では、読んだ下書き・設定・マスタの版の変更も含む。§7.5） | 最新の状態を読み直して、もう一度試すよう促す |
| `InternalError` | 500 | 想定外の例外 | 少し待ってやり直すよう促す |

ショートカットで指定されたカテゴリ名が存在しない場合、ドメインの `CategoryNotFound` は表の `404 NotFound`（`resource: "category"`）に対応させ、既定カテゴリなど別のカテゴリへは置き換えない。

`SettlementNotReady` の状態コードは、`errors` に下の表で 409 の種類が 1 つでも含まれれば 409、含まれなければ（422 の種類だけなら）422 とする。たとえば `SalaryMissing`（422）と `BalancesStale`（409）が同時にあれば 409 を返す。今の状態と食い違っていると、足りない入力を埋めても確定できないため、状態の食い違いを優先して知らせる。どちらの場合も、本文の `errors` には理由をすべて入れる（§9）。

`errors`（`CompletionError`）ごとの状態コードと画面の扱いは次のとおりとする。

| `CompletionError` | 状態コード | 画面の扱い |
| :--- | :--- | :--- |
| `SalaryMissing`・`CostLineUnconfirmed`（`name` 付き）・`BalancesMissing` | 422 | 該当するステップへ戻す |
| `CostTotalOutOfRange` | 422 | ステップ 2 へ戻し、定期支出の合計が上限（1兆円）を超えていることを示す |
| `VariableBudgetOutOfRange` | 422 | 次のサイクルの予算の枠の合計が上限（1兆円）を超えていることを示し、予算の枠の設定を見直すよう促す |
| `LowVariableNotAcknowledged`（`warnings` 付き）・`SamePayPeriodNotAcknowledged`・`UnrecordedNotAcknowledged`（`unrecordedAmount` 付き） | 409 | 確認ダイアログを表示し、同意後に再送する |
| `BalancesStale`・`BalancesCardsChanged` | 409 | ステップ 3 へ戻し、残高を写し直させる |
| `CycleMismatch` | 409 | 最新の状態を読み直して、もう一度試すよう促す |

状態コードは、次の基準で使い分ける。

- **400（要求の誤り）**：入力の形や項目の範囲が契約に合わない（Zod 検証の失敗、JSON として読めない本文、1 つの要求だけで決まる上限超過や組み合わせの誤り、マスタ更新での既存 ID の重複、精算ステップ 2 の行構成の誤り）。
- **409（状態の食い違い）**：サーバーの今の状態と食い違っている（未セットアップ／セットアップ済み、マスタ一覧の送り忘れや同時更新の衝突、精算中のデータ変更や確認待ち）。
- **422（業務制約の違反）**：形は正しいが、入力が足りない・既存データとの業務制約に合わない（発生日の範囲外、アーカイブ済みカテゴリの指定、名前の重複、既定カテゴリのアーカイブ、合計上限の超過など）。

## 9. 要件で決まっていなかったため、決めたこと

| 項目 | 決定 | 理由 |
| :--- | :--- | :--- |
| 確認ダイアログの確認を、サーバーでも求めるか | 求める。`completeSettlement` の要求に確認済みの印を付けさせ、無ければ 409 を返す。低い変動費・同一給料期間・記録漏れの 3 つとも同じ扱いにする | 画面を通らない呼び出し（再送や将来の別の画面）でも、確認なしで確定しないようにするため |
| 完了時の失敗をいくつ返すか | すべてを配列で返す。ただし記録漏れの確認は、ほかの入力がそろって記録漏れを計算できるときだけ判定する | 画面で、足りない入力をまとめて示すため。記録漏れは、入力がそろわないと値が決まらないため |
| 初回セットアップ | 空の状態から開始する。`POST /api/setup` で設定・予算の枠・カード・初回サイクルを 1 バッチで作成し、完了まで他 API は `NotSetUp` を返す | 設定レコードと開いたサイクルが存在しないと各機能が動作しないため |
| 下書き中のマスタ変更 | ウィザード再開時に下書きへ反映する。手動で変更した行は維持する（`refreshCostLines`） | マスタを修正したのに下書きが古いまま残る、といった不整合を利用者が意識せずに済むようにするため |
| ショートカットのカテゴリ指定 | カテゴリ名で指定する | ショートカット設定時に ID を調べる手間を省くため |
| 発生日の許容範囲 | 現サイクルの開始日〜当日。ショートカット経由は常に登録日とする | 確定済みサイクルの期間や未来日に記録されると、明細出力や予算の枠の集計がずれるため |
| 同一給料期間内での再精算 | 禁止はせず、確認ダイアログで同意を求める（`SamePayPeriodNotAcknowledged`） | 定期支出の二重差し引きを防ぎつつ、土日祝で給料が前倒し支給された月に給料日前でも精算できるようにするため |
| 事前照合を伴う書き込み | ユースケース層で事前検証したうえで、DB トリガーでも再検証する。合計上限のみ割り込みによる超過を許容する | D1 では読みながら書くトランザクションを利用できないため |
| 予算の枠の今日・今週の合計 | 今のサイクルの支出だけを、発生日で絞って数える。サイクルの境目をまたいで数えない | 新しいサイクルの枠は、前のサイクルの支出と切り離して始めるため。精算した日の朝の支出が、新しい枠を減らさない |
| 祝日の表にない年 | 土日でなければ平日とみなす | 表の更新を忘れても計算が止まらないようにするため。平日型の枠が祝日の分だけ多めになるが、表を更新すれば次のサイクルから直る |
| 精算の再開位置 | ステップ 3 の保存でステップ 4 へ進む。確定で 5、取り消しで 4 に戻す | ステップ 4・5 には保存する入力がないため |

円の演算（`classify`・`splitAt`・`ceilDiv`・`floorDivByDays`）および `PlainDate.daysUntil` については、`src/domain/money/yen.ts`・`src/domain/calendar/plain-date.ts` の実装を正とする。
