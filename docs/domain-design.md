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

本書は、[コード構成・コーディング規約](coding-guide.md) の層ごとに、型・計算関数・ユースケース・API の形を決める。業務要件と計算式の正本は [要件定義書](requirements.md)、テーブル定義の正本は [DBスキーマ](schema.md) である。計算式は転記せず、節番号で参照する。

本書のコードは設計を示すためのイメージである。ただし次の 2 点は、2026-12-04 に作業用の別フォルダで実際に書いて確かめた（リポジトリには入れていない）。

- §3.4・§3.5 の配分ルール・揃った入力・配分・振替の型と `computeSettlement` を TS 7.0.2 の厳格な設定で書き、要件 §6 の例1〜例4 がすべて通ること。
- §3.5 の `#` フィールドによって、構造が同じオブジェクトを代入できなくなること。

## 1. 設計の原則

本書の設計は、次の 4 つの原則に従う。

### 1.1 不正な状態は、型で作れなくする
「精算が完了しているのに総スイープ額が無い」「比率モードなのに比率が無い」といった状態は、DB では `CHECK` 制約で防ぐ［schema §3.1・§5.1］。コードでも同じ状態を、型で表せなくする。たとえば配分ルールは、`kind` によって持つフィールドが変わる判別共用体にする（§3.4）。比率モードの値には、必ず比率がある。

### 1.2 計算は失敗しない関数にし、失敗は入力と検証に集める
総スイープ額の計算そのものは、入力が揃っていれば失敗しない。そこで、精算は次の 2 段に分ける。

1. **検証**：下書き（未入力を含む）を受け取り、入力が揃っているか、古くなっていないかを調べる。失敗しうるので `Result` を返す。
2. **計算**：揃った入力（`ReadySettlement`）だけを受け取り、結果を返す。失敗しないので `Result` を返さない。

こうすると、計算の関数は「すべての入力に対して答えを返す」ことになり、性質ベースのテストで網羅的に確かめやすい。失敗の扱いは検証の 1 か所に集まる。

「失敗しない」は、円の値の範囲でも成り立たせる。円の足し算は、一般には結果が安全な整数を超えうる（`Yen.add` は `Result` を返す。coding-guide §4.1）。そこで、計算に渡す値はすべて、合計の上限（1兆円）以下の `BoundedYen` にする［要件 §6 合計の上限］。入力の値（1億円以下）と 1 サイクルの合計がこれに当たり、合計が上限を超える入力は、入力の時点で拒む。計算は `BoundedYen` を最大 7 個足し引きする `Yen.linear` だけで書くので、結果は ±7兆円に収まり、失敗しない。ダッシュボード（§3.6）も同じである。

### 1.3 0 円の振替は、型で作れなくする
要件は、0 円の振替をチェックリストから省くと定めている［要件 §5.3-5］。振替の金額を `PositiveYen`（1 以上の円）にすると、0 円の振替を作るコードは型エラーになる。省き忘れが起きない。

### 1.4 状態は判別共用体で表し、遷移は関数にする
サイクルの「開いている／閉じている」、定期支出の行の「確定／未確定」は、`boolean` や `null` 許容の列ではなく、別の型にする。閉じたサイクルに支出を追加する関数は、開いたサイクルの型しか受け取らない。

## 2. 値の型

値の型（`Yen`・`NonNegativeYen`・`PositiveYen`・`RatioBp`・`PlainDate`・`Instant`・各 ID）は、[コード構成・コーディング規約](coding-guide.md) §4.1 のとおりとする。本書では次を追加で決める。

- **入力の上限**：`NonNegativeYen` と `PositiveYen` を外部の入力から作る関数（`Yen.input`）は、1億円を超える値を拒む［要件 §6 金額の制約］。計算の途中で作る `Yen`（符号付き）には上限を課さない。
- **合計の上限**：`BoundedYen` は、合計の上限（1兆円）以下の 0 以上の円である［要件 §6 合計の上限］。`Yen.input` の結果と、1 サイクルの合計（`Yen.addBounded`・`sumBounded` で作る。上限を超えると `AboveTotalLimit`）がこれに当たる。精算・ダッシュボードの入力は、すべてこの型にする（§1.2）。
- **日付・時刻の範囲**：`PlainDate` は 1900-01-01（月曜日）〜9999-12-31、`PlainMonth` は 1900 年 1 月〜9999 年 12 月、`Instant` は JST でその範囲に入る時刻だけを表す。作る関数（`of`・`addDays`・前後の月など）は、範囲の外なら `OutOfRange` で失敗する。年月日の取り出しや ISO 形式の文字列が、どの値でも正しく動くようにするためである。下限を月曜日にしたので、週の始まりは範囲の外に出ない。`addDays` は整数の日数だけを受け取る。`PlainMonth` の年は検証済みの `Year`（1900〜9999 の整数）なので、スプレッドで年だけを書き換えて範囲の外の月を作ることはできない。
- **`PlainMonth`**：年と月の組（例：2026 年 12 月）。給料月と年払いの更新月の判定に使う。
- **`Month`**：1〜12 の整数。年払いの更新月に使う。
- **`DayOfMonth`**：1〜31 の整数。給料日に使う。
- **`OffsetDays`**：0〜27 の整数。給料日から精算目安日までの日数 N に使う［要件 §5.4］。
- **`NonEmptyText`**：前後の空白を除いて 1 文字以上の文字列。カテゴリ名・返済先の名称などに使う［schema §1.7］置き場所は `src/domain/non-empty-text.ts` とする。

## 3. ドメインモデル

### 3.1 サイクル

```ts
type OpenCycle = {
  readonly status: "open";
  readonly id: CycleId;
  readonly startedAt: Instant;
  readonly debitOpeningBalance: BoundedYen;
  readonly variableBudget: BoundedYen;
  readonly debitChangeCount: number;   // schema §4.4
};

type ClosedCycle = Omit<OpenCycle, "status"> & {
  readonly status: "closed";
  readonly closedAt: Instant;
};

type Cycle = OpenCycle | ClosedCycle;
```

- 支出・途中補充の追加・修正・削除を行う関数は、`OpenCycle` だけを受け取る［要件 §5.2］。閉じたサイクルの行を編集する経路は、型の上で存在しない。
- DB の `cycles.closed_at` が NULL かどうかで、`db` がどちらの型を作るかを決める。
- `settlement` と `budget` の双方から参照するため、`src/domain/cycle/cycle.ts` に配置する。

### 3.2 支出と途中補充

```ts
type PaymentKind = "debit" | "external";

type Expense = {
  readonly id: ExpenseId;
  readonly cycleId: CycleId;
  readonly occurredOn: PlainDate;
  readonly amount: PositiveYen;
  readonly categoryId: CategoryId;
  readonly paymentKind: PaymentKind;
  readonly memo: NonEmptyText | null;
};

type DebitTopUp = {
  readonly id: DebitTopUpId;
  readonly cycleId: CycleId;
  readonly occurredOn: PlainDate;
  readonly amount: PositiveYen;
  readonly memo: NonEmptyText | null;
};
```

発生日は現サイクルの開始日（JST）から当日までに限定し［要件 §5.2］、支出および途中補充の追加・修正時にドメイン関数で検証する。

```ts
// 要件 §5.2
function checkOccurredOn(date: PlainDate, cycleStart: PlainDate, today: PlainDate): Result<PlainDate, OccurredOnError>;

type OccurredOnError = { readonly type: "OccurredOnOutOfRange"; readonly earliest: PlainDate; readonly latest: PlainDate };
```

ショートカット経由の登録では、省略されたカテゴリや支払方法の補完と合計上限の検証をドメイン関数 `resolveShortcutExpense` で行う。発生日は常に登録日（JST の今日）とする［要件 §5.2］。カテゴリは ID ではなくカテゴリ名で指定する。ショートカットの設定が読みやすく、事前に ID を調べる手間を省けるためである。検索時は前後の空白を取り除いたうえで、完全一致するカテゴリだけを対象とする（`categories.name` は UNIQUE［schema §3.2］）。

支払方法の既定値の補完、アーカイブ済みカテゴリの拒否、および 1 サイクル・暦週の合計上限（1兆円）の検証は、Web からの支出登録と同じ `newExpense` を共有する。成功時は登録する支出と解決後のカテゴリ名を返す。

```ts
// 要件 §5.2、schema §8 Q3
type ShortcutExpenseInput = {
  readonly amount: PositiveBoundedYen;
  readonly category: NonEmptyText | null;
  readonly paymentKind: PaymentKind | null;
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

マスタの定期支出は、発生パターンごとに持つ値が違う［要件 §4 用語、schema §3.3］。

```ts
type RecurringCost =
  | { readonly kind: "fixed";          readonly id: RecurringCostId; readonly name: NonEmptyText; readonly costGroup: CostGroup; readonly amount: BoundedYen }
  | { readonly kind: "annual_reserve"; readonly id: RecurringCostId; readonly name: NonEmptyText; readonly costGroup: CostGroup; readonly annualAmount: PositiveBoundedYen; readonly renewalMonth: Month }
  | { readonly kind: "variable";       readonly id: RecurringCostId; readonly name: NonEmptyText; readonly costGroup: CostGroup; readonly referenceAmount: BoundedYen | null }
  | { readonly kind: "occasional";     readonly id: RecurringCostId; readonly name: NonEmptyText; readonly costGroup: CostGroup; readonly referenceAmount: BoundedYen | null };

type CostGroup = "living" | "subscription" | "debt_minimum" | "other";
```

`variable` と `occasional` の `referenceAmount` はマスタ上の任意の目安額であり、精算の自動確定額や合計上限（`AboveTotalLimit` の `master`）には含めない［schema §3.3、要件 §6 合計の上限］。

精算の下書き行は「確定」と「未確定」を別の型として表す。未確定になり得るのは、`variable` と初回精算時のみ表示される「使い始める前の利用分」（`pre_start`）だけである［要件 §5.9、schema §5.2］。

```ts
type CostLine =
  | { readonly state: "confirmed";   readonly source: RecurringCostRef | "adhoc" | "pre_start"; readonly name: NonEmptyText; readonly amount: BoundedYen; readonly edited: boolean }
  | { readonly state: "unconfirmed"; readonly source: (RecurringCostRef & { readonly kind: "variable" }) | "pre_start"; readonly name: NonEmptyText };
```

- `edited` は、利用者が手動で金額を上書き・入力したかどうかを示すフラグであり、下書き再開時にマスタ変更を反映するかの判定に用いる（後述の `refreshCostLines`）。
- `pre_start` の行は、完了済みの精算がまだない初回精算の下書きにのみ、表示名 `"使い始める前の利用分"`・未確定状態で末尾に 1 行生成する（`0` 円を含む明示的な入力を行うと `edited = true` で確定する）。金額が入力されるまでは `CostLineUnconfirmed` により精算を確定できないため、計上漏れを防げる。計算上は臨時固定費と同様に定期支出の合計へ含める。

完了した精算の行は、すべて確定している。履歴では `Extract<CostLine, { state: "confirmed" }>` を `ConfirmedCostLine` と名付けて使う。

下書きを作るときの各行の初期状態［schema §5.2］は、1 つの関数で作る。

```ts
// 要件 §5.3-2
function initialCostLine(cost: RecurringCost): CostLine;
// fixed → confirmed（既定額）
// annual_reserve → confirmed（ceil(年額 ÷ 12)）
// variable → unconfirmed
// occasional → confirmed（0 円）

// 要件 §5.9：初回精算（完了済みの精算がまだない場合）であれば、末尾に未確定の pre_start 行を追加する
function initialCostLines(costs: readonly RecurringCost[], isFirstSettlement: boolean): readonly CostLine[];

// 要件 §5.3：下書き再開時に、マスタにおける定期支出の変更を反映する
// - 未確定の行と edited が false のマスタ由来行：最新のマスタ値で再生成する（アーカイブ済みの項目は除外）
// - マスタにあって下書きにない使用中の定期支出：initialCostLine で末尾に追加する
// - confirmed かつ edited が true の行（アーカイブ済みを含む）・adhoc・pre_start：そのまま維持する
function refreshCostLines(lines: readonly CostLine[], costs: readonly RecurringCost[]): readonly CostLine[];
```

確認ダイアログとヒントも、ドメインの関数で判定する。画面と API は、この結果を表示し、確認を受け取るだけにする。

```ts
// 要件 §5.3-2：0 円、または前回実績の 50% 未満なら確認を求める。前回実績が無ければ求めない
function lowVariableWarnings(lines: readonly CostLine[], previous: PreviousActuals): readonly LowVariableWarning[];

// 要件 §5.3-2：前回 0 円だった不定期の項目に「今月請求の可能性あり」を出す
function occasionalHints(costs: readonly RecurringCost[], previous: PreviousActuals): readonly RecurringCostId[];

// 要件 §5.3-2：給料月が更新月と一致する年払いの項目を返す
function renewalReminders(costs: readonly RecurringCost[], payMonth: PlainMonth): readonly RecurringCostId[];
```

`PreviousActuals` は `ReadonlyMap<RecurringCostId, NonNegativeYen>` として定義し、直前の完了済み精算における定期支出ごとの実績額を保持する。初回精算時は空の Map を渡す。

「50% 未満」は、`amount × 2 < previous` と整数で比べる。`amount < previous × 0.5` と書くと、小数の比較になるためである。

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
  readonly currentStep: WizardStep;                 // 1〜6
  readonly salary: BoundedYen | null;            // ステップ 1
  readonly extraIncome: BoundedYen;
  readonly costLines: readonly CostLine[];           // ステップ 2
  readonly debitBalance: DebitBalanceEntry | null;   // ステップ 3
  readonly external: ExternalEntry | null;           // ステップ 4
};

// ステップ 3 で入れた実残高と、その時点の変更回数［schema §4.4］
type DebitBalanceEntry = { readonly balance: BoundedYen; readonly atChangeCount: number };

// ステップ 4 で確認した外部払いの合計と、確定した実績［schema §5.1］
type ExternalEntry = { readonly recordedTotal: BoundedYen; readonly actual: BoundedYen };
```

`DebitBalanceEntry` と `ExternalEntry` は、2 つの値の組で 1 つの型にする。schema §5.1 の「両方 NULL か両方非 NULL」の制約を、型で表すためである。

#### 検証

```ts
// ReadySettlement の static メソッドとして定義する（後述）
function validateForCompletion(
  draft: SettlementDraft,
  cycle: OpenCycle,
  current: CurrentCycleTotals,          // 今のサイクルの ID と、デビット入力合計・途中補充合計・外部払い入力合計
  next: { readonly variableBudget: BoundedYen; readonly rule: SweepRule },
  previous: PreviousActuals,            // 前回の精算の実績。低い変動費の確認（§3.3）の判定に使う
  paydayCheck: { readonly today: PlainDate; readonly payday: DayOfMonth },  // 同一給料期間内での再精算確認に使う
  acknowledged: { readonly lowVariable: boolean; readonly samePayPeriod: boolean },
): Result<ReadySettlement, readonly CompletionError[]>;

type CompletionError =
  | { readonly type: "CycleMismatch" }                                    // 下書き・合計が cycle のものでない。これだけを返す
  | { readonly type: "SalaryMissing" }
  | { readonly type: "CostLineUnconfirmed"; readonly name: NonEmptyText }
  | { readonly type: "CostTotalOutOfRange" }                              // 確定した行の合計が合計の上限（1兆円）を超える
  | { readonly type: "DebitBalanceMissing" }
  | { readonly type: "DebitBalanceStale" }                                // 変更回数が一致しない［schema §4.4］
  | { readonly type: "ExternalMissing" }
  | { readonly type: "ExternalTotalChanged"; readonly latest: NonNegativeYen } // 合計が一致しない［schema §5.1］
  | { readonly type: "LowVariableNotAcknowledged"; readonly warnings: readonly LowVariableWarning[] }
  | { readonly type: "SamePayPeriodNotAcknowledged" };                    // サイクル開始日より後、当日までに給料日がなく、未確認
```

- 「給料日を迎えていない」ことは、`samePayPeriod(サイクルの開始日, today, payday)`（`nextPaydayAfter(サイクルの開始日, payday)` が `today` より後、または暦の上限で次の給料日が範囲外であること）で判定する［要件 §5.3］。開始日当日は数えず、次の給料日当日は「迎えた」とみなす。下書き API では応答の `samePayPeriod` で知らせ、`preview` の計算では同意済みとみなす。確定時には、要求の `acknowledged` で明示の同意を求める（§7.5）。
- 失敗は最初の 1 つで止めず、すべてを配列で返す。画面が「足りない入力」をまとめて示せるようにするためである。
- 失敗の種類ごとに、ウィザードのどのステップへ戻すかが決まる（§8）。

#### 揃った入力と、計算

```ts
class ReadySettlement {
  readonly salary: BoundedYen;
  readonly extraIncome: BoundedYen;
  readonly costTotal: BoundedYen;            // 確定した行の合計
  readonly debitOpeningBalance: BoundedYen;
  readonly topUpTotal: BoundedYen;
  readonly debitRecordedTotal: BoundedYen;
  readonly debitActualBalance: BoundedYen;
  readonly externalActual: BoundedYen;
  readonly nextVariableBudget: BoundedYen;
  readonly rule: SweepRule;
  readonly #validated = true;   // 後述。構造が同じオブジェクトを代入できなくする

  private constructor(/* 上のフィールドすべて */) { /* ... */ }

  static validateForCompletion(/* 上の検証の引数 */): Result<ReadySettlement, readonly CompletionError[]> { /* ... */ }
}

function computeSettlement(input: ReadySettlement): SettlementResult;   // 要件 §6 月次精算。失敗しない（§1.2）

type SettlementResult = {
  readonly debitSpent: Yen;
  readonly unrecordedAmount: Yen;
  readonly mainSurplus: Yen;
  readonly variableSurplus: Yen;
  readonly totalSweep: Yen;
  readonly debitRefill: Yen;
  readonly allocation: Allocation;
  readonly transfers: readonly Transfer[];
};
```

`ReadySettlement` は、検証を通らない入力で `computeSettlement` を呼ぶ経路を、型の上で無くすための型である。そのために、次の 2 つを両方行う。

- コンストラクターを `private` にし、作れるのを `ReadySettlement.validateForCompletion` だけにする。
- `#` で始まるフィールド（JavaScript の private フィールド）を 1 つ持たせる。

2 つ目が要るのは、TS が型を「構造」で比べるためである。`private` コンストラクターだけでは、同じフィールドを持つオブジェクトリテラルを `ReadySettlement` 型の変数に代入できてしまう。`#` のフィールドがある class には、構造が同じでも代入できない。どちらの挙動も、手元で TS 7.0.2 で確認した。

#### 配分と振替

```ts
// 総スイープ額の符号で、2 つの場合に分ける［要件 §5.3-5］
type Allocation =
  | { readonly kind: "surplus"; readonly extraRepayment: NonNegativeYen; readonly savings: NonNegativeYen }
  | { readonly kind: "deficit"; readonly shortfall: PositiveYen };

type Transfer =
  | { readonly kind: "debit_refill";       readonly amount: PositiveYen }   // メイン → デビット
  | { readonly kind: "debit_return";       readonly amount: PositiveYen }   // デビット → メイン（余剰回収）
  | { readonly kind: "extra_repayment";    readonly label: NonEmptyText; readonly amount: PositiveYen }
  | { readonly kind: "savings";            readonly amount: PositiveYen }
  | { readonly kind: "savings_withdrawal"; readonly amount: PositiveYen };  // 貯金 → メイン（補填）
```

- 赤字のとき、`Allocation` は `deficit` になり、追加返済と貯金のフィールドそのものが無い。赤字なのに貯金へ振り替える、という組み合わせは作れない。
- 振替の金額は `PositiveYen` なので、0 円の振替は作れない（§1.3）。
- `Transfer` の `kind` は、schema §5.3 の `settlement_transfers.kind` と同じ値にする。

#### 完了と取り消し

```ts
type CompletedSettlement = {
  readonly id: SettlementId;
  readonly cycleId: CycleId;
  readonly input: CompletedInput;
  readonly result: SettlementResult;
  readonly completedAt: Instant;
};

// 完了時の入力の写し。schema §5.1・§5.2 が保存している列だけで作れる形にする
type CompletedInput = {
  readonly salary: NonNegativeYen;
  readonly extraIncome: NonNegativeYen;
  readonly extraIncomeMemo: NonEmptyText | null;
  readonly costLines: readonly ConfirmedCostLine[];
  readonly debitActualBalance: NonNegativeYen;
  readonly external: ExternalEntry;
  readonly nextVariableBudget: NonNegativeYen;
};

// 要件 §5.3-6
type UndoTarget = { readonly id: SettlementId; readonly cycleId: CycleId };   // 判定に使うのは ID だけ

function planUndo(
  target: UndoTarget,
  latest: SettlementId,
  nextCycle: { readonly expenseCount: number; readonly topUpCount: number },
): Result<UndoPlan, UndoError>;

type UndoError =
  | { readonly type: "NotLatest" }
  | { readonly type: "NextCycleNotEmpty" };
```

`CompletedSettlement` は、`ReadySettlement` を持たない。`db` は履歴の一覧や取り消しのために、D1 の行から `CompletedSettlement` を組み立てる。そのとき、次の 2 つの理由で `ReadySettlement` は作れないためである。

- `ReadySettlement` を作れるのは `validateForCompletion` だけで、それは開いたサイクル（`OpenCycle`）を受け取る。完了した精算のサイクルは閉じている。
- 配分ルール（`SweepRule`）は、schema §5.1 に保存していない。完了後にマスタの配分ルールを変えると、当時のルールは DB から分からない。当時の配分の結果は `extra_repayment`・`savings` の列と振替の行に残っているので、履歴の表示には足りる。

そこで、`ReadySettlement` は「完了するときの計算の入力」専用とし、完了後は保存した列だけから作れる `CompletedInput` に置き換える。`result` の各値も、schema §5.1 の計算結果の 8 列と §5.3 の振替の行から作る。`allocation` は、`total_sweep` が 0 以上なら `surplus`（`extra_repayment`・`savings` の列）、負なら `deficit`（`shortfall` は `total_sweep` の符号を反転した値）とする。

### 3.6 ダッシュボード

ダッシュボードの値［要件 §5.1・§6 平時ダッシュボード］は、1 つの入力から 1 つの出力を作る関数にまとめる。

```ts
function buildDashboard(input: DashboardInput): DashboardView;   // 失敗しない（§1.2）

type DashboardInput = {
  readonly today: PlainDate;
  readonly cycle: OpenCycle;
  readonly settlementTargetDate: PlainDate;
  readonly debitRecordedTotal: CycleTotal;
  readonly externalRecordedTotal: CycleTotal;
  readonly topUpTotal: CycleTotal;
  readonly categories: readonly CategoryUsage[];        // カテゴリごとの今のサイクルの合計と個別枠
  readonly dailyCap: DailyCapUsage | null;               // 今日と今週の対象カテゴリの合計（CalendarTotal）
};

// どちらも BoundedYen（1兆円以下）。集計の契約が違うので、名前を分ける
type CycleTotal = BoundedYen;     // 今のサイクルで集計する。サイクルの合計の上限で抑える
type CalendarTotal = BoundedYen;  // 発生日で集計する。今週はサイクルの境目をまたぐ［schema §4.2］。暦週の合計の上限で抑える

type DashboardView = {
  readonly spendableRemaining: Yen;
  readonly debitTheoreticalBalance: Yen;
  readonly externalTotal: NonNegativeYen;
  readonly categoryRemaining: readonly { readonly categoryId: CategoryId; readonly remaining: Yen; readonly over: boolean }[];
  readonly dailyCap: { readonly todayRemaining: Yen; readonly weekRemaining: Yen } | null;
  readonly pace: Pace;
};

type Pace =
  | { readonly kind: "on_track"; readonly daysLeft: number; readonly perDay: Yen }
  | { readonly kind: "settlement_due"; readonly perDay: Yen };   // 目安日の当日か、過ぎた。残り日数は 1 として計算する
```

`settlement_due` を別の場合にするのは、要件が目安日の当日と超過時に「精算時期です」と表示すると定めているためである［要件 §5.1］。画面は `kind` で表示を分ける。

## 4. 計算関数の一覧

`domain` の公開関数と、対応する要件、性質ベースのテストで確かめる性質を一覧にする。性質のテストは、[コード構成・コーディング規約](coding-guide.md) §5.2 の約束により必須である。

### 4.1 暦（`domain/calendar/`）

| 関数 | 要件 | 性質 |
| :--- | :--- | :--- |
| `PlainDate.fromInstant(i: Instant): PlainDate` | 要件 §6 タイムゾーン | `Date` で JST に変換した日付と一致する |
| `PlainDate.addDays(d, n): Result<PlainDate, PlainDateError>`・`daysBetween(a, b)` | ― | `daysBetween(d, addDays(d, n)) = n`。整数でない `n` と、範囲の外に出る結果は失敗する |
| `PlainDate.dayOfWeek(d)`・`weekStart(d)` | 要件 §5.1（今週は月〜日） | `weekStart(d)` は月曜日で、`d` との差が 0〜6 日 |
| `paydayIn(month: PlainMonth, payday: DayOfMonth): PlainDate` | 要件 §5.4（無い日は月末） | 結果は必ずその月の中にある |
| `nextPaydayAfter(date: PlainDate, payday)`・`samePayPeriod(start, today, payday)` | 要件 §5.3・§5.4 | `nextPaydayAfter` は `date` より後で最初の給料日を返す（9999 年 12 月の給料日以後は失敗）。`samePayPeriod` は開始日より後・当日以前に給料日が無いときだけ `true`（開始日当日は数えず、次の給料日当日は含む） |
| `settlementTargetDate(cycleStart: PlainDate, payday, offset: OffsetDays): Result<PlainDate, _>` | 要件 §5.4、schema §3.1.1 | 結果は `cycleStart` より後で、次の給料日を追い越さない。9999-12-31 を超えるときだけ失敗する |
| `payMonth(date: PlainDate, payday): Result<PlainMonth, _>` | 要件 §4 用語（給料月） | 結果の月の給料日は `date` 以前で、その次の給料日は `date` より後。1900 年 1 月の給料日より前の日付だけ失敗する |

### 4.2 精算（`domain/settlement/`）

| 関数 | 要件 | 性質 |
| :--- | :--- | :--- |
| `computeSettlement(input): SettlementResult` | 要件 §6 月次精算・例1〜例4 | 例1〜例4 と一致する。`totalSweep = mainSurplus + variableSurplus`。`unrecordedAmount = debitTheoreticalBalance − debitActualBalance`。入力がすべて合計の上限ちょうどでも正しい値を返す |
| `allocate(total: Yen, rule: SweepRule): Allocation` | 要件 §6 総スイープ額の配分・端数処理 | `surplus` なら `extraRepayment + savings = total`、`0 ≦ extraRepayment ≦ total`。`deficit` なら `shortfall = −total` |
| `buildTransfers(result, rule): readonly Transfer[]` | 要件 §5.3-5 | 0 円の振替が無い。赤字なら `savings_withdrawal` があり、`savings` と `extra_repayment` が無い |
| `ReadySettlement.validateForCompletion(...)` | 要件 §5.3、schema §4.4・§5.1 | 入力がすべて揃い、古くなければ必ず成功する。どれか 1 つでも欠ければ必ず失敗する |
| `planUndo(...)` | 要件 §5.3-6 | 直近で、次のサイクルが空のときだけ成功する |

### 4.3 定期支出（`domain/recurring-cost/`）

| 関数 | 要件 | 性質 |
| :--- | :--- | :--- |
| `annualReserveInstallment(annual: PositiveBoundedYen): PositiveBoundedYen` | 要件 §6 端数処理（`ceil(年額 ÷ 12)`） | `annual ≦ m × 12 < annual + 12` |
| `initialCostLine(cost): CostLine` | 要件 §5.3-2、schema §5.2 | `variable` だけが `unconfirmed` になる |
| `initialCostLines(costs, isFirst)` | 要件 §5.9 | `pre_start` 行は初回精算時のみちょうど 1 行含まれる |
| `refreshCostLines(lines, costs)` | 要件 §5.3 | `edited` な行・`adhoc`・`pre_start` は変化しない。同じマスタで再度適用しても結果が変わらない（冪等性） |
| `lowVariableWarnings(...)` | 要件 §5.3-2 | 前回実績が無ければ空。`amount × 2 < previous` または `amount = 0` のときだけ警告がある |
| `occasionalHints(...)`・`renewalReminders(...)` | 要件 §5.3-2 | ― （例のテストで確かめる） |

### 4.4 ダッシュボード（`domain/budget/`）

| 関数 | 要件 | 性質 |
| :--- | :--- | :--- |
| `buildDashboard(input): DashboardView` | 要件 §5.1・§6 平時ダッシュボード | 外部払いが個別枠を超えても、`spendableRemaining` から二重に引かれない（例2） |
| `pace(spendable: Yen, today, target): Pace` | 要件 §5.1・§6（`floor`、目安日の当日と超過時は 1 日） | `perDay × daysLeft ≦ spendable`（`spendable ≧ 0` のとき） |

### 4.5 明細（`domain/statement/`）

| 関数 | 要件 | 性質 |
| :--- | :--- | :--- |
| `renderStatement(rows, adjustments): string` | 要件 §5.7 | カテゴリ別の合計の和が、調整分を含まない総合計と一致する（調整分は末尾に別の行で併記する）。支払方法だけを入れ替えた入力に対して、出力が変わらない |

`renderStatement` は、1 サイクル分の支出と途中補充（`rows`）と、精算の調整分（`adjustments`）から Markdown の本文を作る。出力は次の順に並ぶ。

1. **支出明細**：支出を 1 件 1 行で、日付・カテゴリ・メモ・金額の順に出す。支払方法は出さない。並びは発生日の昇順で、同じ日は登録 ID の昇順とする。
2. **カテゴリ別合計**：カテゴリごとの合計を、支出明細に初めて出てきた順に出す。
3. **総合計**：支出の合計である。途中補充も調整分も含めない。
4. **途中補充**：途中補充があるときだけ、独立した欄に日付・メモ・金額を出す。並びは支出と同じである。
5. **調整分**：精算が完了したサイクルで、0 円でない項目だけを末尾に出す。項目は未記録分と、外部払い実績修正差額（実績 − 日次入力の合計）の 2 つである。精算が完了していないサイクルでは `adjustments` が `null` になり、この欄は出ない。

途中補充を総合計から外すのは、途中補充が支出ではなく、メイン口座からデビット口座への資金移動だからである（コーディネーター判断。Issue #65 に記録）。たとえば、デビット払い 300 円・外部払い 200 円・途中補充 1,000 円のサイクルでは、総合計は 500 円になる。こうしておくと、支出の集計と末尾の調整分を、そのまま照らし合わせられる。

メモとカテゴリ名は、利用者が入力した文字列である。そのため出力の前に、改行を含む空白の連続を 1 つの空白にまとめ、Markdown の記号をエスケープする。メモに改行や `|` が入っていても、1 件 1 行の構造は崩れない。

## 5. 不変条件の置き場所

1 つの制約を、どの層で守るかを決める。DB の `CHECK` と型の両方で守るものは、「どちらかが壊れても、もう片方で止まる」ように二重にしている。

| 不変条件 | 型 | 生成関数 | DB の `CHECK` | テスト |
| :--- | :---: | :---: | :---: | :--- |
| 金額は整数で、入力は 0〜1億円（`PositiveYen` の項目は 1〜1億円）。例外として、外部払い実績（精算ステップ 4）は初期値でも手入力でも 0〜1兆円［要件 §6 金額の制約］ | ○ | ○ | ○ | 性質 |
| 比率は 0〜10000 | ○ | ○ | ○ | 性質 |
| 配分ルールごとの必須項目 | ○（§3.4） | ― | ○ | 例 |
| 閉じたサイクルの支出を編集しない | ○（§3.1） | ― | トリガー［schema §4.5］ | 結合 |
| 発生日は現サイクルの開始日〜当日 | ― | ○（`checkOccurredOn`） | ― | 性質 |
| 0 円の振替を作らない | ○（§1.3） | ― | ○（`amount >= 1`） | 性質 |
| 完了した精算には入力と結果がすべてある | ○（`CompletedSettlement`・`CompletedInput`） | ― | ○ | 結合（行からの組み立て） |
| 計算は検証を通った入力でしか行わない | ○（`ReadySettlement` の `private` コンストラクター） | ○ | ― | ― |
| 追加返済＋貯金＝総スイープ額 | ― | ― | ― | 性質 |
| 実残高は、入力後に支出が変わったら無効 | ― | ○（`ReadySettlement.validateForCompletion`） | トリガー［schema §4.4］ | 結合・シナリオ |
| 開いているサイクルは常に 1 件 | ― | ― | 部分ユニークインデックス［schema §4.1］ | 結合 |
| 取り消しは直近かつ次のサイクルが空のときだけ | ― | ○（`planUndo`） | 外部キーの `RESTRICT`［schema §5.4］ | 性質・シナリオ |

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

テーブル単位で切ると、「精算を閉じ、振替を書き、次のサイクルを作る」という一連の書き込みを、ユースケースが複数回の呼び出しで組み立てることになる。途中で失敗すると、半端な状態が DB に残る。操作の単位で切れば、`db` が 1 回の D1 バッチ（トランザクション）にまとめられる［schema §5.4］。

下書き操作も同様に、操作の単位で分けている。`startDraft` は下書き行と初期の定期支出行（`settlement_cost_lines`）を 1 回の D1 バッチで作成し、並行リクエストが先に作成済みで `UNIQUE` 制約に当たった場合は既存の下書きを上書きせず戻る。`saveDraft` はステップごとの判別共用体 `DraftStepWrite` を受け取り、対象ステップの列（ステップ 2 では行一式）だけを更新する。あわせてステップ 3 の実残高は保存時の `cycles.debit_change_count` と組で記録し、ステップ 4 は更新 SQL の `WHERE` 句でも現在の外部払い合計との一致を照合して、不一致や対象不在のときは何も書かずに `false` を返す（詳細は §7.3）。

`complete` と `undo` が `Result` を返すのは、事前検証からバッチ実行までの間にショートカット経由の支出が割り込む可能性があるためである。この場合はバッチ内のトリガーまたは外部キー制約で失敗し、バッチ全体がロールバックされる［schema §4.5・§5.4］。`db` 層はその失敗を `CompleteConflict`・`UndoConflict` として返す。

D1 は Workers 側から `BEGIN`〜`COMMIT` によるインタラクティブな読み書きトランザクションを使えない。バッチ実行は全体が成功するかロールバックされるかの二択であり、途中で読み取った値に応じて処理を分岐させることはできない。そのため、「事前条件を照合してから書き込む」処理はユースケース側で事前に確認したうえで、割り込み対策として DB トリガーでも再検証する（schema §4.5）。

一方、合計の上限（1兆円）についてはトリガーを設けない。判定から書き込みまでの間に別リクエストが割り込むと上限をわずかに超過する余地は残るが、1兆円は家計の実運用で到達しない値であるため許容する（2026-12-06 決定）。

### 6.2 ユースケースの一覧

| ユースケース | 主な口 | 要件 |
| :--- | :--- | :--- |
| `setUp` | `MasterRepository`・`Clock` | 要件 §5.9 |
| `recordExpense` | `ExpenseRepository` | 要件 §5.2 |
| `listExpenses`・`editExpense`・`deleteExpense` | `RecordRepository`・`ExpenseRepository`（合計の照合）・`CategoryRepository`・`Clock` | 要件 §5.2 |
| `recordShortcutExpense` | `ExpenseRepository`・`SetupRepository`（`requireSetup` から設定を取得）・`CategoryRepository` | 要件 §5.2 |
| `listTopUps`・`recordTopUp`・`editTopUp`・`deleteTopUp` | `RecordRepository`・`Clock` | 要件 §5.2 |
| `getDashboard` | `DashboardRepository`・`Clock` | 要件 §5.1 |
| `startSettlement`・`updateSettlementStep` | `SettlementRepository` | 要件 §5.3 |
| `completeSettlement` | `SettlementRepository`・`Clock` | 要件 §5.3 |
| `undoLastSettlement` | `SettlementRepository` | 要件 §5.3-6 |
| `checkTransfer` | `SettlementRepository`・`SetupRepository`・`Clock` | 要件 §5.3-6・§5.6 |
| `listSettlements` | `SettlementRepository`・`SetupRepository` | 要件 §5.6 |
| `exportStatement` | `StatementRepository`・`SetupRepository` | 要件 §5.7 |
| マスタの編集（設定・カテゴリ・定期支出） | `MasterRepository` | 要件 §5.4 |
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
| `GET /api/top-ups` ／ `POST /api/top-ups` | 今のサイクルの途中補充の一覧［要件 §5.2］ ／ `recordTopUp` |
| `PATCH /api/top-ups/:id` ／ `DELETE /api/top-ups/:id` | `editTopUp` ／ `deleteTopUp` |
| `GET /api/settlement/draft` ／ `POST /api/settlement/draft` | 下書きの取得 ／ `startSettlement` |
| `PUT /api/settlement/draft/steps/:step` | `updateSettlementStep`（ステップ 1〜4 の入力） |
| `POST /api/settlement/draft/complete` | `completeSettlement` |
| `POST /api/settlements/latest/undo` | `undoLastSettlement` |
| `PATCH /api/settlements/:id/transfers/:transferId` | `checkTransfer` |
| `GET /api/settlements` | `listSettlements` |
| `GET /api/statement` | `exportStatement`（サイクルを指定。任意の期間の指定は未対応） |
| `GET`・`PUT /api/settings`、`/api/categories`、`/api/recurring-costs` | マスタの編集 |
| `POST`・`DELETE /api/push-subscriptions` | Web Push の購読（§7.8） |

### 7.1 契約の細部（`src/contract/`）

- **初回セットアップ（`POST /api/setup`）**：`debitOpeningBalance`（今のデビット口座残高）は省略できる。省略時は `variableBudget` と同額として扱う［要件 §5.4・§5.9］。
- **マスタの更新（`PUT /api/categories`・`PUT /api/recurring-costs`・`PUT /api/settings`）**：
  - `PUT /api/categories`・`PUT /api/recurring-costs` は、使っている（アーカイブしていない）項目の一覧を送る。配列の順が並び順になる。新規は `id: null`、アーカイブするときは `archived: true`、アーカイブ済みを戻すときは `archived: false` で送る。送らなかったアーカイブ済みの項目は変えない（物理削除はしない［schema §1.6］）。一方、使っている項目を送り忘れた場合は並び順が決まらないため 409 で拒み、同じ既存 ID を 2 回送った場合は 400（`InvalidRequest`）で拒む。1 回の送信上限は **100 件**（アーカイブ済みは送らなくてよいため、この枠を使わない）。
  - `GET` および `PUT` の応答はアーカイブ済みを含めて全件を並び順で返し、件数の上限は設けない。`GET`・`PUT /api/recurring-costs` の応答では、`annual_reserve` に計算済みの 1 サイクルあたり積立額 `installment`（`ceil(年額 ÷ 12)`）を含める。
  - `PUT /api/settings` はすべての項目を送る（部分更新はしない）。
  - 同時更新の扱い、設定変更が反映されるタイミング、およびショートカット既定カテゴリとアーカイブの競合対策は、次の **§7.2** にまとめる。
- **部分更新の `PATCH`（`PATCH /api/expenses/:id`・`PATCH /api/top-ups/:id`）**：送った項目だけを変更し、項目が 1 つもない空の本文（`{}`）は拒む。`memo` に `null` または空文字を送るとメモを消去する。支出の `PATCH` でカテゴリだけを変更しても、`paymentKind` を送らなければ支払方法は変えない。
- **ショートカット（`POST /api/shortcut/expenses`）**：必須は `amount` のみ。発生日（`occurredOn`）のキーは受け付けない（常に登録日［要件 §5.2］）。iOS ショートカットは変数が空でもキーを空文字で送る場合があるため、`category`・`memo`・`clientRequestId` の 3 項目は前後の空白を除いて空になる文字列を「省略（`null`）」として扱う（`category: ""` は既定カテゴリ、`memo`・`clientRequestId` の空文字は `null`）。一方、`paymentKind` はキー自体を省略したときだけカテゴリの既定の支払方法を使い、空文字（`""`）など列挙値以外の文字列は `400`（`InvalidRequest`）で拒む。応答は `{ expense, categoryName, duplicated }` で、新規登録は `201`（`duplicated: false`）、同じ `clientRequestId` の再送は `200`（`duplicated: true`）を返す。
  - **同一 `clientRequestId` の再送と並行送信**：初回セットアップの確認後（未完了は `409 NotSetUp`）、同じ `clientRequestId` の支出がすでにあれば、現在のカテゴリ状態や合計上限を再検証しない。サイクルをまたいでいても、最初に記録した支出とそのカテゴリの現在の名前を `200`（`duplicated: true`）で返す。並行して同じ ID が届いた場合も、検証失敗時の再確認と DB の `UNIQUE` 制約（競合時は挿入せず既存行を読み直す）により、支出とデビット変更回数を二重に増やさず同じ応答を返す。
  - **認証の分岐と検証**：Worker は `POST /api/shortcut/expenses` のメソッドとパスが完全一致する場合だけ、`Authorization: Bearer <TOKEN>`（RFC 6750 の `b64token` 形式）を Worker Secret `SHORTCUT_TOKEN` と照合する。同じパスの GET を含め、他の API リクエストには Access の JWT を求める。比較時は双方を SHA-256 で固定長のダイジェストに変換し、`crypto.subtle.timingSafeEqual` で定時間比較する。`SHORTCUT_TOKEN` が未設定・空文字・空白のみの場合は `401 Unauthorized` を返す。
- **精算の下書きと `preview`（`GET`・`POST /api/settlement/draft`、`PUT /api/settlement/draft/steps/:step`、`POST /api/settlements/latest/undo`）**：下書きの応答（`SettlementDraftResponse`）にステップ 5 の見込み表示用の `preview`（`{ kind: "ready", result }` または `{ kind: "not_ready", errors }`）を持たせる。`preview` の計算では確認ダイアログ（低い変動費・同一給料期間）は同意済みとみなす。実際の同意は確定（`POST /api/settlement/draft/complete`）の要求 `{ acknowledged: { lowVariable, samePayPeriod } }` で改めて求める。`POST /api/settlement/draft` と `POST /api/settlements/latest/undo` の要求本文は空のオブジェクト `{}` とする。下書きの作成・再開、マスタ変更の反映、再開位置、およびステップ保存の整合性保護は、**§7.3** にまとめる。
- **精算ステップ 1〜4 の入力（`PUT /api/settlement/draft/steps/:step`）**：パスパラメータ `:step` は入力のある `"1"`〜`"4"` のみ受け付ける。
  - ステップ 1：全項目（`salary`・`extraIncome`・`extraIncomeMemo`）を送る。
  - ステップ 2：行の並びを配列でまるごと送り（配列の順が並び順、上限 **200 件**。使用中の定期支出をすべて含め、初回のみ `pre_start` を 1 行含める。同じ定期支出 ID や `pre_start` は重複させない）、行の種類（`kind`: `recurring_cost`・`adhoc`・`pre_start`）で判別する。定期支出の行（`recurring_cost`）の `amount` は、`{ entry: "master" }`（マスタの額に従う。`edited = false` となり、下書き再開時にマスタの変更で更新される。`variable` はマスタに額がないため未確定のまま）か、`{ entry: "manual", value }`（手で入れた額で確定。`edited = true` となり、下書き再開時にマスタが変わっても保つ）で送る。マスタの既定額と同じ額を手で入力した場合も「マスタに従う」と区別できる［schema §5.2 の `edited`］。`adhoc` は `name`・`amount` を必須とする。`pre_start` の `amount: null` は未回答（未確定）、`0` は「なし」として確定する。
  - ステップ 3：`debitActualBalance`（0〜1億円）を送る。
  - ステップ 4：外部払い実績（`externalActual`、0〜1兆円）に加え、画面に表示していた外部払いの日次入力合計（`recordedTotal`、0〜1兆円）も送る。現在の外部払い合計と一致しなければ `ExternalTotalChanged`（409）で拒み、画面を開いている間に外部払いが入っても古い合計のまま確認してしまわないようにする。保存する SQL でも一致を照合する（§7.3.4）［schema §5.1］。
- **暦日とパス ID の範囲**：暦日（`YYYY-MM-DD`）は `PlainDate` と同じ `1900-01-01`〜`9999-12-31` の実在する日付のみを受け付け、`api` で `PlainDate` に変換する際に失敗しないようにする。パスの ID（`:id`・`:transferId`）は先頭が `0` でない 10 進数字のみを受け付けて 1 以上の安全な整数に変換する（`"01"`・`"1e3"`・空白つき等を拒む）。
- **文字数・件数の上限と文字列の扱い**：文字列は前後の空白を除いた（`trim`）うえで長さを数え（UTF-16 単位）、メモ・`clientRequestId` などの任意項目は空文字を `null` にそろえる。名前（カテゴリ名・定期支出名・返済先名・外部払い表示名）は最大 **50 文字**、メモ・`clientRequestId` は最大 **200 文字**とする。Web Push 購読の `endpoint` は `https` のみで最大 **2,048 文字**、`keys.p256dh`・`keys.auth`（base64url）は最大 **200 文字**とする。配列の件数は、カテゴリ更新・定期支出更新が **100 件**、精算ステップ 2 の行が **200 件**を上限とする（家計の実運用で届かない値とし、巨大な入力だけを入口で拒む）。
- **明細の出力（`GET /api/statement`）**：クエリ `cycleId` でサイクルを 1 つ指定し、`200` で `{ markdown: string }` を返す。`markdown` はそのままコピーできる明細の本文である（§4.5）。`cycleId` はパスの ID と同じく、先頭が `0` でない 10 進数字だけを受け付ける。ほかのクエリを付けると `400`（`InvalidRequest`）で拒む。動作と失敗は **§7.6** にまとめる。
- **未対応の契約**：明細の出力で任意の期間を指定する形は、期間をまたぐ調整分の扱いが未決のため、まだ契約にない。

### 7.2 マスタ更新の動作（同時更新・反映時期・既定カテゴリの保護）

#### 7.2.1 一覧の同時更新（`PUT /api/categories`・`PUT /api/recurring-costs`）

カテゴリと定期支出マスタは、どちらも「使用中の項目を一覧でまとめて保存する」仕組みのため、**一覧を実際に書き換える場合**は同じ方法で同時更新の衝突を防ぐ。

- **防ぐ事故**：2 つの更新リクエストが同時に走ったときに、変更が半端に混ざったり並び順が重複したりすること。
- **仕組み**：サーバーは 1 回のバッチで「現在の一覧」と「版番号（`settings.category_revision`・`settings.recurring_cost_revision`）」を同じ時点で読み取る。検証を通したあとの保存バッチの先頭で版番号を `+1` し、読み取りから保存までの間に別の更新が割り込んで版が進んでいれば、DB トリガー（schema §4.5）がバッチ全体を取り消す。この場合は何も書き込まず、**409**（`CategoriesChanged`・`RecurringCostsChanged`）を返す。
  - **保存対象が 0 件のときの扱い**：`PUT /api/categories` は書き込む項目が 0 件なら DB の版を照合・更新せず最新の一覧を返す。`PUT /api/recurring-costs` にはこの分岐がなく、0 件の更新でも版を照合・更新する。
- **どこまで防げて、何は防げないか**：
  - **防げること**：サーバー上で並行した 2 つの保存の衝突。また、別タブで**使用中（アーカイブされていない）の新しい項目**が追加されたあとに古い画面から保存した場合も、使用中の項目の送り忘れとして **409**（`ActiveCategoryMissing`・`ActiveRecurringCostMissing`）で止まる。
  - **防げないこと（既知の限界）**：API の要求本文には「画面が一覧を読み込んだ時点の版番号」を含めていない。そのため、**リクエストがサーバーに届く前にすでに完了していた既存項目への変更**（例：別タブで家賃の金額だけを変えて保存したあとに、古い画面から同じ ID 一覧を保存する）や、アーカイブ済み項目の追加は衝突にならず、後から送った内容で保存される。個人利用のアプリであり契約を単純に保つため、この範囲は許容する。

#### 7.2.2 設定の更新と反映のタイミング（`PUT /api/settings`）

`PUT /api/settings` は全項目を `settings` へ保存する（部分更新はしない）。単一行の全置換であり版番号は持たないため、2 つの更新が同時に届いた場合は、後から確定した 1 回分が有効になる。

設定を保存すると、その値は次の機能から参照される。ダッシュボード（`GET /api/dashboard`）の再取得、カテゴリ更新（`PUT /api/categories`）での既定カテゴリ保護、ショートカット支出登録（`POST /api/shortcut/expenses`）での既定カテゴリ参照、精算下書き・ステップ API（`GET`・`POST /api/settlement/draft`、`PUT /api/settlement/draft/steps/:step`）での参照・見込み計算、精算の確定（`POST /api/settlement/draft/complete`）での配分と次サイクルへの反映、および通知の判定（Cron の `sendReminders`、§7.8）である。

| 設定項目 | 反映されるタイミング（仕様） | 振る舞いと理由 | 参照する機能の状態 |
| :--- | :--- | :--- | :--- |
| `payday`（給料日）<br/>`reminderOffsetDays`（精算目安日までの日数） | **即時**（ダッシュボード再取得に反映） | 今のサイクルの開始日（`cycles.started_at`）は変えず、最新の値から精算目安日と 1 日あたりペースを計算し直す。通知の目安日も、次の判定から新しい値で求める［schema §3.1.1］ | ダッシュボード、精算下書きの同一給料期間判定、確定時の明示確認のいずれも実装済み |
| `dailyCapAmount`（1 日キャップ上限額）<br/>`externalPaymentLabel`（外部払いの表示名） | **即時**（ダッシュボード再取得に反映） | 精算計算には影響しないため、設定をそのまま表示に反映する［要件 §5.4］ | 実装済み（ダッシュボード） |
| `shortcutDefaultCategoryId`（ショートカット既定カテゴリ） | **即時**（次のショートカット登録から） | カテゴリ省略時の補完で最新の設定を参照する。アーカイブ禁止の保護（§7.2.3）は保存直後から効く | 実装済み（既定カテゴリの保護・ショートカット登録） |
| `pushEnabled`（プッシュ通知の有効／無効） | **即時**（次の通知判定から） | 通知の要否を判定するときに最新の設定を参照する［schema §6.1］ | 実装済み（Cron の通知判定、§7.8） |
| `defaultSalary`（給料の目安） | **精算ステップ 1 の初期値** | 精算ウィザードのステップ 1 の初期値として参照する。確定済みの精算履歴は変わらない［schema §1.1・§3.1］ | 実装済み（精算下書きの `step1.defaultSalary`） |
| `sweepRule`（配分ルール） | **精算確定時点の設定** | 下書き作成後に変更した場合も、精算を確定する時点の設定で配分と振替を計算する。確定済みの精算履歴は当時の結果を保つため変わらない［schema §1.1・§5.1］ | 下書きの `preview`・表示、確定への適用のいずれも実装済み |
| `variableBudget`（変動費の月枠） | **精算確定時点の設定 → 次のサイクルから** | `settings` だけを更新し、今のサイクルの `cycles.variable_budget` は変えない。精算確定時点の設定値が、次のサイクルの変動費枠（`next_variable_budget`）として使われる［要件 §5.4、schema §3.1・§5.1］ | 現サイクルの据え置き、下書きの `preview`・表示、次サイクルへの適用のいずれも実装済み |

たとえば、今のサイクルの途中で変動費の月枠を 50,000円から 60,000円に変えても、ダッシュボードの「実質あと使える額」は今のサイクルの枠のまま変わらない。一方、給料日や精算目安日までの日数を変えると、今のサイクルの開始日は据え置いたまま、ダッシュボードの目安日とペースだけがすぐに再計算される。

#### 7.2.3 ショートカット既定カテゴリとアーカイブの整合性

ショートカットの既定カテゴリ（`shortcutDefaultCategoryId`）に指定できるのは、存在して使用中（アーカイブされていない）のカテゴリか、`null`（未設定）だけとする。また、既定カテゴリに設定中のカテゴリはアーカイブできない［schema §8 Q5］。

「設定で既定に選ぶ更新」と「そのカテゴリをアーカイブする更新」が同時に届いても、アーカイブ済みのカテゴリが既定に残らないよう、書き込み時に DB トリガーでも双方から照合する［schema §4.5］。

| 操作と状況 | 失敗（`ApiError`） | 状態コード |
| :--- | :--- | :---: |
| `PUT /api/settings` で存在しないカテゴリ ID を指定した | `NotFound`（`resource: "category"`） | 404 |
| `PUT /api/settings` でアーカイブ済みのカテゴリ ID を指定した | `CategoryArchived` | 422 |
| `PUT /api/categories` で既定に設定中のカテゴリをアーカイブしようとした | `ShortcutDefaultCategoryArchived` | 422 |

### 7.3 精算下書きとステップ保存の動作（作成・再開・マスタ反映・整合性保護）

PR #45（#39）で扱うのは精算下書きの作成・取得・再開（`GET`・`POST /api/settlement/draft`）とステップ 1〜4 の保存（`PUT /api/settlement/draft/steps/:step`）までであり、精算の確定と直近の取り消しは §7.5 にまとめる。初回セットアップが完了するまでは、認証と入力検証（パス・本文の契約チェック）を通った要求に対して **409**（`NotSetUp`）を返す（未認証は先に **401** `Unauthorized`、パス・本文の検証失敗は先に **400** `InvalidRequest` になる）。

#### 7.3.1 下書きの作成・取得・再開と初回精算の判定（`GET`・`POST /api/settlement/draft`）

| 観点 | `GET /api/settlement/draft` | `POST /api/settlement/draft` |
| :--- | :--- | :--- |
| 要求本文 | なし | 空のオブジェクト `{}` |
| 下書きがないとき | **404**（`NotFound`、`resource: "settlement_draft"`） | 新規作成（`currentStep = 1`・初期行を生成）して **200** |
| 下書きがあるとき | 再開用の応答を **200** で返す | 作り直さず再開用の応答を **200** で返す |
| DB への書き込み | なし | 新規作成時のみ |

- **同時作成と原子性**：`POST` で新規作成するときは、`settlements` への 1 行追加と初期の `settlement_cost_lines` の追加を 1 回の D1 バッチで実行する。初期行の挿入が失敗すればバッチ全体が取り消され、行のない下書きは残らない。同じサイクルに 2 件の `POST` が同時に届いた場合も、2 件目は `settlements.cycle_id` の `UNIQUE` 制約違反を受けて既存の下書き・行を上書きせずに抜け、読み直した既存の下書きを **200** で返す。
- **初回精算の判定（`isFirstSettlement`）とヒント・見込み計算**：
  - 完了済み（`status = 'completed'`）の精算が 1 件もなければ初回精算（`isFirstSettlement = true`）とみなし、ステップ 2 の末尾に未確定の `pre_start` 行（「使い始める前の利用分」）を 1 行生成する。完了済みの精算が 1 件でもあれば、その精算の明細行が 0 件でも 2 回目以降（`isFirstSettlement = false`）と判定する。
  - `step2.previousActuals` は直近の完了済み精算（`completed_at`・`id` の降順で 1 件）の実績から、再反映後の下書き行に含まれる `variable` 項目の ID だけを返す。`step2.occasionalHints` は前回 `0` 円だった使用中の `occasional` 項目、`step2.renewalReminders` は給料月（`payMonth(today, payday)`）が更新月と一致する使用中の `annual_reserve` 項目を返す（1900 年 1 月の給料日より前など暦の下限で給料月を求められないときは空配列）。
  - `preview` は `ReadySettlement.validateForCompletion` に現在の `settings.variableBudget`・`settings.sweepRule` を渡し、確認ダイアログ 2 点（低い変動費・同一給料期間）は同意済み（`{ lowVariable: true, samePayPeriod: true }`）として計算する。

#### 7.3.2 再開時のマスタ反映と、DB へ保存するタイミング

- **防ぐ事故**：下書きを途中で止めたあとに定期支出マスタを追加・変更・アーカイブしても、再開時に古い固定費のまま精算してしまわないようにする。一方で、利用者が手で直した金額までマスタで上書きして消さない。
- **読み取りと書き込みの分離**：`GET /api/settlement/draft` と既存下書きへの `POST /api/settlement/draft` は、読み取った行へメモリ上で `refreshCostLines` を適用した結果を応答と `preview` に使うだけで、DB（`settlement_cost_lines`）は書き換えない。DB の行が置き換わるのは `PUT /api/settlement/draft/steps/2` を保存したときだけであり、ステップ 1・3・4 の保存では行に触れない。

| 下書きの行・マスタの状態 | 再開時の扱い（応答・`preview`） | 具体例 |
| :--- | :--- | :--- |
| 未確定の行、または `edited = false` のマスタ由来行（マスタで使用中） | 最新のマスタ値で `initialCostLine` により再生成する（名称・区分・金額を更新） | 家賃を 60,000円から 62,000円へ変えると、`edited = false` の行は 62,000円に更新される |
| 未確定の行、または `edited = false` のマスタ由来行（マスタでアーカイブ済み） | 下書きの応答から除外する | 解約したサブスクをマスタでアーカイブすると、再開時の行一覧から消える |
| `confirmed` かつ `edited = true` の行 | マスタの変更やアーカイブがあっても、そのまま維持する（既定額と同額を手入力した行も含む） | 家賃を `{ entry: "manual", value: 60000 }` で保存したあとマスタを 62,000円へ変えたりアーカイブしたりしても、60,000円のまま残る |
| マスタにある使用中の定期支出で、下書きにまだない項目 | `initialCostLine` で末尾へ追加する | 下書き作成後に追加した定期支出（電気代など）が末尾に現れる |
| 臨時固定費（`adhoc`）・使い始める前の利用分（`pre_start`） | そのまま維持する | ステップ 2 で追加した臨時固定費や入力済みの `pre_start` は消えない |

- **ステップ 2 再保存時のアーカイブ済み手入力行と `{ entry: "master" }` の扱い**：
  - すでに下書きへ `confirmed` かつ `edited = true` として保存済みの定期支出行は、その後マスタでアーカイブされていても、`{ entry: "manual", value }` での上書き保存を受け付ける（保存済みの出どころ・名称を保ったまま金額を更新する）。
  - 使用中の定期支出を `{ entry: "master" }` で送ると、その時点のマスタに従う行（`initialCostLine`、`edited = false`。`variable` は未確定）へ戻る。一方、存在しない ID、未手入力のアーカイブ済み ID、またはアーカイブ済みの手入力行に対して `{ entry: "master" }` を送った場合は **404**（`NotFound`、`resource: "recurring_cost"`）で拒む。

#### 7.3.3 再開位置（`currentStep`）の進め方

- 下書きは `currentStep = 1` で開始する。ステップ 1〜4（`N`）の保存に成功するたび、DB 上で `max(current_step, N + 1)` へ更新する。
- 後ろのステップへ進んだあとに手前のステップをやり直しても、再開位置は戻らない（例：ステップ 4 まで保存して `currentStep = 5` になったあとにステップ 2 を修正保存しても、`currentStep` は `5` のまま）。反対に、ステップ 1 から直接ステップ 3 を保存した場合は他のステップの入力を変えずに `currentStep = 4` へ進む。
- `currentStep` はウィザードの再開位置の目安であり、全入力の充足や最新性は保証しない。確認ダイアログの同意を除く入力不足・上限超過・陳腐化（`stale`）の判断には、`preview`（`ready`／`not_ready`）と `step3.actualBalance.stale`・`step4.confirmed.stale` を使う。
- 一方で `preview.kind === "ready"` は 2 種の確認ダイアログ（低い変動費・同一給料期間）を同意済みとみなした見込み計算の結果であり、実際の確定可否そのものには使えない（たとえば給料日前に必要な金額をすべて入力した状態では、未同意でも `samePayPeriod: true` と `preview.kind === "ready"` が両立する）。実際の確定では、開始時の `samePayPeriod` や低い変動費の警告を踏まえて確定要求の `acknowledged` を送り、未同意があれば確定 API（§7.5）が返す **409** `SettlementNotReady` の `errors[]` で判断する［要件 §5.3］。

#### 7.3.4 ステップ 1〜4 の保存時の検証と整合性保護（`PUT /api/settlement/draft/steps/:step`）

共通の前提として、下書きが存在しない状態、または更新対象のサイクル・下書きが保存時点で消えていた（別サイクルへ移っていた）場合は、何も書き込まず **404**（`NotFound`、`resource: "settlement_draft"`）を返す。各ステップの保存は、他ステップの入力列を上書きしない。

| ステップ | 保存内容と整合性保護 | 主な失敗と状態コード |
| :--- | :--- | :--- |
| ステップ 1 | `salary`・`extraIncome`・`extraIncomeMemo` を保存する。 | 形・範囲の不備は **400**（`InvalidRequest`） |
| ステップ 2 | 送信した行配列の順で `settlement_cost_lines` を 1 バッチで置き換える（`json_each` により 200 行を 1 クエリで挿入し D1 のバインド変数上限に収める）。同じ `recurringCostId` の重複・使用中の定期支出の送り忘れ・初回以外または 2 行以上の `pre_start` は保存せず拒む。確定済み行の合計が 1兆円を超える場合も拒む。 | 上限 200 件超過や形不備・定期支出 ID 重複・使用中項目の不足・`pre_start` 行数誤り（`path: ["lines"]`）は **400**（`InvalidRequest`）／不明または `{ entry: "master" }` のアーカイブ済み ID は **404**（`NotFound`、`recurring_cost`）／行合計の 1兆円超過は **422**（`AboveTotalLimit`、`scope: "step2"`） |
| ステップ 3 | `debitActualBalance` と保存時点の `cycles.debit_change_count` を同じ `UPDATE` で組にして保存する。保存後にデビット支出や途中補充が追加・修正・削除されると DB トリガーで変更回数が進み、以後の読み取りでは `step3.actualBalance.stale = true`（`preview` に `DebitBalanceStale`）になる。ステップ 4 の確認状態には影響しない。 | 形・範囲の不備は **400**（`InvalidRequest`） |
| ステップ 4 | 事前の計算値比較と、保存する `UPDATE` の `WHERE` 句の双方で「送信した `recordedTotal` ＝ 今のサイクルの外部払い合計」を照合する［schema §5.1］。検証後に外部払いが追加されていても書き込まず、再読み込みした最新合計を添えて拒む。保存後に外部払いの合計が変わった場合、以後の読み取りでは `step4.confirmed.stale = true`（`preview` に `ExternalTotalChanged`）になる。ステップ 3 の実残高には影響しない。 | `recordedTotal` が現在の合計と不一致（事前照合または保存 SQL の照合で検知）なら **409**（`ExternalTotalChanged`、`latest` 付き）／1兆円超過や形不備は **400**（`InvalidRequest`） |

- **どこまで防げて、何は防げないか**：
  - **防げること**：ステップ 4 の画面表示後に別経路（ショートカット等）から外部払いが入ったまま古い確認合計で確定値を保存する事故（事前検証＋保存 SQL `WHERE` 照合の両方で阻止）。また保存後に起きたデビット支出・途中補充や外部払いの変更を、`step3` と `step4` で独立して陳腐化（`stale`）として検知できる。
  - **防げないこと（既知の境界）**：ステップ 3 の要求本文には画面が読んだ時点の変更回数を含めないため、ステップ 3 の画面表示から保存までの間に起きたデビット変更は保存時点の最新回数と組になって保存される（ステップ 3 保存**後**の変更は `stale` で検知）。ステップ 4 は金額の合計で照合するため、保存後に同額の追加と削除が相殺して合計が同じになった場合は再確認を求めない［schema §5.1］。確定直前の最終防衛線は、確定バッチの照合と DB 照合トリガーである（§7.5）。

### 7.4 支出・途中補充の一覧・修正・削除（`/api/expenses`・`/api/top-ups`）

この節は、支出と途中補充を後から見直す API の動作を定める。対象は今のサイクル（開いているサイクル）の明細だけである。閉じたサイクルの明細は、ID が実在していても見つからないものとして扱う（コーディネーター判断。Issue #65 に記録）。過去のサイクルの明細を閲覧する API は、画面の実装で必要になったときに足す。

| 操作 | 成功時の応答 | 主な失敗と状態コード |
| :--- | :--- | :--- |
| `GET /api/expenses` | **200** `{ expenses }` | ― |
| `PATCH /api/expenses/:id` | **200** 修正後の支出 | 不在・閉じたサイクルの ID は **404**（`NotFound`、`expense`）／存在しないカテゴリは **404**（`NotFound`、`category`）／別のアーカイブ済みカテゴリへの付け替えは **422**（`CategoryArchived`）／発生日の範囲外は **422**（`OccurredOnOutOfRange`）／合計の上限超過は **422**（`AboveTotalLimit`、`cycle_expenses`・`week_expenses`） |
| `DELETE /api/expenses/:id` | **204**（本文なし） | 不在・閉じたサイクルの ID は **404**（`NotFound`、`expense`） |
| `GET /api/top-ups` | **200** `{ topUps }` | ― |
| `POST /api/top-ups` | **201** 登録した途中補充 | 発生日の範囲外は **422**（`OccurredOnOutOfRange`）／合計の上限超過は **422**（`AboveTotalLimit`、`cycle_top_ups`） |
| `PATCH /api/top-ups/:id` | **200** 修正後の途中補充 | 不在・閉じたサイクルの ID は **404**（`NotFound`、`top_up`）／発生日の範囲外・合計の上限超過は `POST` と同じ |
| `DELETE /api/top-ups/:id` | **204**（本文なし） | 不在・閉じたサイクルの ID は **404**（`NotFound`、`top_up`） |

どの操作も、初回セットアップ前は **409**（`NotSetUp`）、形の誤りは **400**（`InvalidRequest`）になる。

- **一覧の並び**：発生日の新しい順で、同じ日は ID の大きい順とする［ui-design §6.4］。
- **修正の照合**：修正後の値で、発生日の範囲と合計の上限をもう一度確かめる。合計は、元の明細の金額を除いてから修正後の金額を足して求める。暦週の合計（`week_expenses`）は、修正後の発生日が属する週で数える。元の明細と同じ週なら元の金額を除き、別の週へ動かすなら除かない。
- **カテゴリを変えない修正**：`categoryId` を省略したとき、または元と同じ ID を送ったときは、元のカテゴリのまま保つ。元のカテゴリがその後アーカイブされていても、金額やメモなどほかの項目は直せる。拒むのは、別のアーカイブ済みカテゴリへの付け替えだけである。
- **精算の陳腐化との関係**：デビット払いの支出と途中補充を追加・修正・削除すると、schema §4.4 のトリガーがデビットの変更回数を進める。そのため、精算ステップ 3 で実残高を入れたあとに修正すると、ステップ 3 だけが陳腐化（`stale`）する。外部払いの支出を変えたときは、ステップ 4 の確認だけが陳腐化する（§7.3.4）。

### 7.5 精算の確定と直近の取り消し（`POST /api/settlement/draft/complete`・`POST /api/settlements/latest/undo`）

この節は、精算を確定して次のサイクルへ進める操作と、それを 1 回だけ取り消す操作の動作を定める。どちらも、初回セットアップ前は **409**（`NotSetUp`）、要求本文の形の誤りは **400**（`InvalidRequest`）になる。

#### 7.5.1 確定（`POST /api/settlement/draft/complete`）

要求本文は `{ acknowledged: { lowVariable, samePayPeriod } }` である（§7.1）。確定は次の順に進む。

1. 下書きと、計算に使うマスタ・設定・日次の合計を読む。下書きの定期支出の行には、再開時と同じく最新のマスタを反映する（§7.3.2）。
2. `ReadySettlement.validateForCompletion` で確定の条件を確かめる。配分ルールと次のサイクルの変動費枠には、確定する時点の設定（`settings.sweepRule`・`settings.variableBudget`）を使う（§7.2.2）。
3. 計算した結果を、1 回の D1 バッチで書き込む。

バッチでは、今のサイクルを閉じ、振替の行（`settlement_transfers`）を作り、次のサイクルを作り、精算を完了にする。次のサイクルの変動費枠とデビット開始残高には、確定時点の `settings.variableBudget` を入れる。振替額が 0 円の項目は行を作らない（§1.3）。精算の明細行には、マスタを反映した時点の値を保存し直す。完了した精算の再開位置（`current_step`）は 6 になる。

成功すると **200** で、完了した精算（`CompleteSettlementResponse`）を返す。応答には、確定した入力・計算結果・振替の一覧（どれも未チェック）が入る。

| 状況 | 失敗（`ApiError`） | 状態コード |
| :--- | :--- | :---: |
| 下書きがない | `NotFound`（`resource: "settlement_draft"`） | 404 |
| 確定の条件を満たさない（入力不足・陳腐化・確認ダイアログの未同意など） | `SettlementNotReady`（`errors` に理由をすべて入れる） | 409 ／ 422（§8） |
| 検証から書き込みまでの間に、別の書き込みが割り込んだ | `CompleteConflict` | 409 |

**割り込みの検知**：手順 1 で読んだ内容が、書き込みの時点でも変わっていないことを、バッチの中で確かめる。食い違えばバッチ全体が取り消され、何も書かれない。別のリクエストが下書きや設定を編集したのに、古い計算結果で上書きしてしまう事故を防ぐためである。照合するのは次の 2 種類である。

- **バッチの条件で照合するもの**：下書きがまだ `draft` で、サイクルが開いていること。下書きの明細行・ステップ 1・3・4 の入力が、読んだときと同じであること。定期支出マスタの版（`settings.recurring_cost_revision`）と、計算に使う設定（変動費の月枠・給料日・配分ルール）が、読んだときと同じであること。
- **DB トリガーで照合するもの**：デビットの変更回数と外部払いの合計が、ステップ 3・4 で確認したときと同じであること［schema §4.5］。ショートカットから支出が割り込んだ場合が、これに当たる。

#### 7.5.2 直近の取り消し（`POST /api/settlements/latest/undo`）

要求本文は空のオブジェクト `{}` である。取り消せるのは、完了した精算のうち最も新しいもの 1 件だけで、次のサイクルに支出も途中補充もないときに限る［要件 §5.3-6］。

取り消しは、schema §5.4 の手順を 1 回の D1 バッチで行う。精算は下書きに戻り、再開位置（`current_step`）は 5 になる。給料・実残高などの入力と、精算の明細行は残す。振替の行とそのチェック状態は消える。

成功すると **200** で、下書きに戻った精算を、下書きの取得（`GET /api/settlement/draft`）と同じ形（`SettlementDraftResponse`）で返す。

| 状況 | 失敗（`ApiError`） | 状態コード |
| :--- | :--- | :---: |
| 完了した精算が 1 件もない | `NotLatest` | 409 |
| 次のサイクルに支出または途中補充がある | `NextCycleNotEmpty` | 409 |
| 判定から書き込みまでの間に、次のサイクルへ支出などが割り込んだ | `UndoConflict` | 409 |

### 7.6 明細の出力（`GET /api/statement`）

この節は、1 サイクル分の明細を Markdown で取り出す API の動作を定める。指定できるのは、開いているサイクルと閉じたサイクルのどちらでもよい。本文の組み立ては §4.5 の `renderStatement` が行う。

- **調整分**：精算が完了したサイクルでは、その精算の未記録分と外部払い実績修正差額のうち、0 円でないものを末尾に出す。今のサイクルのように精算が完了していないサイクルでは、調整分を出さない。
- **失敗**：初回セットアップ前は **409**（`NotSetUp`）、クエリの誤り（`cycleId` の欠落・形の誤り・余分なクエリ）は **400**（`InvalidRequest`）、存在しないサイクルは **404**（`NotFound`、`resource: "cycle"`）になる。

### 7.7 精算の履歴と振替チェック（`GET /api/settlements`・`PATCH /api/settlements/:id/transfers/:transferId`）

この節は、確定した精算を見返す API と、振替を銀行アプリで実行したかどうかを記録する API の動作を定める［要件 §5.3-6・§5.6］。どちらも、初回セットアップ前は **409**（`NotSetUp`）を返す（§7）。

#### 7.7.1 履歴の一覧（`GET /api/settlements`）

確定した精算をすべて、`200` で `{ settlements }` として返す。下書きの精算は含めない。直近の取り消しで下書きに戻した精算も、履歴から消える。

- **並び**：確定日時（`completed_at`）の新しい順で、同じ日時なら ID の大きい順とする。先頭の精算は、直近の取り消し（§7.5.2）の対象と同じになる。
- **中身**：各精算は、確定した入力・計算結果・振替の一覧を持つ。形は確定の応答（`CompleteSettlementResponse`）と同じである。定期支出の行は確定した行だけを、振替は確定したときの並び順で返す。各振替には ID と、実行した時刻（`checkedAt`、未実行なら `null`）が入る。振替が 0 件の精算も履歴に含める。
- **値の出どころ**：どの値も、確定したときに保存した値をそのまま返す。今の設定やマスタから計算し直さない［schema §1.1・§5.1］。精算・定期支出の行・振替は、1 回の読み取りバッチでそろえて読む。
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

- **1 つの項目の値だけで決まる上限**（入力の上限 1億円、精算ステップ 4 の外部払い実績の上限 1兆円、文字数・件数の上限など）は、`contract` の Zod 検証で拒んで **400（`InvalidRequest`）** にする［coding-guide §4.6］。
- **すでに記録した値との合計で決まる上限**（1 サイクルの日次支出 `cycle_expenses`、サイクルをまたぐ暦週［月〜日、発生日で数える］の日次支出 `week_expenses`、1 サイクルの途中補充 `cycle_top_ups`、予算マスタの確定額 `master`、精算ステップ 2 の行 `step2`）は、**422（`AboveTotalLimit`、`scope` に `TotalLimitScope` を入れる。精算確定時の行合計超過は `SettlementNotReady` 内の `CostTotalOutOfRange`）** に限る。`TotalLimitScope` に外部払い実績は含めない。

| 失敗（`ApiError`） | 状態コード | 起きる場面（主な原因） | 画面の扱い |
| :--- | :---: | :--- | :--- |
| `InvalidRequest`（`issues` 付き） | 400 | 入力の形や項目の範囲が契約に合わない（Zod 検証失敗、JSON として読めない本文、1 項目だけで決まる金額上限［1億円・外部払い実績 1兆円］や文字数・件数の上限超過、マスタ更新での既存 ID の重複、精算ステップ 2 での定期支出 ID の重複・使用中項目の不足・`pre_start` 行数の誤り） | 入力欄にエラーを出す |
| `Unauthorized` | 401 | Access の JWT、またはショートカットのトークンが無い・誤り | 再読み込み・再認証を促す |
| `NotFound`（`resource` 付き） | 404 | 対象が存在しない（`expense`・`top_up`・`category`・`recurring_cost`・`settlement_draft`・`settlement`・`transfer`・`push_subscription`・`cycle`。支出・途中補充の修正・削除で閉じたサイクルの ID を指定した場合、明細の出力で存在しないサイクルを指定した場合、ショートカットで存在しないカテゴリ名を指定した場合の `CategoryNotFound`、定期支出マスタの不明な ID、設定の既定カテゴリに存在しない ID、精算下書き未作成時の取得・更新・確定、ステップ 2 での不明・未手入力アーカイブ済み定期支出 ID を指定した場合を含む） | 対象が見つからない旨を示し、最新の一覧を読み直す |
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
| `ShortcutDefaultCategoryArchived` | 422 | ショートカットの既定カテゴリに設定中のカテゴリをアーカイブしようとした［schema §8 Q5］ | 先に設定画面で既定カテゴリを変更または解除するよう促す |
| `AboveTotalLimit`（`scope` 付き） | 422 | 既存データとの合計が 1兆円を超える（`scope`：`cycle_expenses`・`week_expenses`・`cycle_top_ups`・`master`・`step2`） | どの上限を超えたかを示し、その入力を受け付けない（既存データは変えない［要件 §6 合計の上限］） |
| `ExternalTotalChanged`（`latest` 付き） | 409 | 精算ステップ 4 の保存で、送信した `recordedTotal` が今の合計と一致しない | ステップ 4 に留まり、最新の合計を示す |
| `SettlementNotReady`（`errors` に `CompletionError` を 1 件以上） | 409 ／ 422 | 精算の確定条件を満たしていない（理由はすべて返す） | 含まれる理由に応じて該当ステップへ戻す・確認ダイアログを出す（下の内訳を参照） |
| `NotLatest`・`NextCycleNotEmpty` | 409 | 取り消せる完了済みの精算がない、または次のサイクルに支出・途中補充がある（§7.5.2） | 取り消せない理由を表示する |
| `CompleteConflict`・`UndoConflict` | 409 | 精算の確定・取り消しの検証から書き込みまでの間に、別の書き込みが割り込んだ（確定では、読んだ下書き・設定・マスタの版の変更も含む。§7.5） | 最新の状態を読み直して、もう一度試すよう促す |
| `InternalError` | 500 | 想定外の例外 | 少し待ってやり直すよう促す |

ショートカットで指定されたカテゴリ名が存在しない場合、ドメインの `CategoryNotFound` は表の `404 NotFound`（`resource: "category"`）に対応させ、既定カテゴリなど別のカテゴリへは置き換えない。

`SettlementNotReady` の状態コードは、`errors` に下の表で 409 の種類が 1 つでも含まれれば 409、含まれなければ（422 の種類だけなら）422 とする。たとえば `SalaryMissing`（422）と `DebitBalanceStale`（409）が同時にあれば 409 を返す。今の状態と食い違っていると、足りない入力を埋めても確定できないため、状態の食い違いを優先して知らせる。どちらの場合も、本文の `errors` には理由をすべて入れる（§9）。

`errors`（`CompletionError`）ごとの状態コードと画面の扱いは次のとおりとする。

| `CompletionError` | 状態コード | 画面の扱い |
| :--- | :--- | :--- |
| `SalaryMissing`・`CostLineUnconfirmed`（`name` 付き）・`DebitBalanceMissing`・`ExternalMissing` | 422 | 該当するステップへ戻す |
| `CostTotalOutOfRange` | 422 | ステップ 2 へ戻し、確定した行の合計が上限（1兆円）を超えていることを示す |
| `LowVariableNotAcknowledged`（`warnings` 付き）・`SamePayPeriodNotAcknowledged` | 409 | 確認ダイアログを表示し、同意後に再送する |
| `DebitBalanceStale` | 409 | ステップ 3 へ戻し、実残高を入れ直させる |
| `ExternalTotalChanged`（`latest` 付き） | 409 | ステップ 4 へ戻し、最新の合計を示す |
| `CycleMismatch` | 409 | 最新の状態を読み直して、もう一度試すよう促す |

状態コードは、次の基準で使い分ける。

- **400（要求の誤り）**：入力の形や項目の範囲が契約に合わない（Zod 検証の失敗、JSON として読めない本文、1 項目だけで決まる上限超過、マスタ更新での既存 ID の重複、精算ステップ 2 の行構成の誤り）。
- **409（状態の食い違い）**：サーバーの今の状態と食い違っている（未セットアップ／セットアップ済み、マスタ一覧の送り忘れや同時更新の衝突、精算中のデータ変更や確認待ち）。
- **422（業務制約の違反）**：形は正しいが、入力が足りない・既存データとの業務制約に合わない（発生日の範囲外、アーカイブ済みカテゴリの指定、カテゴリ名の重複、既定カテゴリのアーカイブ、合計上限の超過など）。

## 9. 要件で決まっていなかったため、決めたこと

| 項目 | 決定 | 理由 |
| :--- | :--- | :--- |
| 「次回精算目安日までの残り日数」に今日を含むか | `残り日数 = 目安日 − 今日`（目安日当日は 0 → 超過と同じく 1 として扱う）。今日は含めない | 目安日当日に「あと 0 日」とならないようにするため。要件 §5.1 の「超過時は 1」と一貫する。当日から「精算時期です」と表示する |
| 確認ダイアログの確認を、サーバーでも求めるか | 求める。`completeSettlement` の要求に確認済みの印を付けさせ、無ければ 409 を返す | 画面を通らない呼び出し（再送や将来の別の画面）でも、確認なしで確定しないようにするため |
| 完了時の失敗をいくつ返すか | すべてを配列で返す | 画面で、足りない入力をまとめて示すため |

3 点とも利用者が了承した（2026-12-05）。要件定義書への反映は [PR #20](https://github.com/kakinatsu/poitto/pull/20) で行う。

2026-12-06 に以下の仕様を利用者と合意し、要件定義書 §5.2・§5.3・§5.9 にも反映した。

| 項目 | 決定 | 理由 |
| :--- | :--- | :--- |
| 初回セットアップ | 空の状態から開始する。`POST /api/setup` で設定レコードと初回サイクルを作成し、完了まで他 API は `NotSetUp` を返す。入力項目は給料日・給料の目安・変動費の月枠・現在のデビット口座残高の 4 点とし、初回サイクルの変動費枠には現在の残高を適用する | 設定レコードと開いたサイクルが存在しないと各機能が動作しないため。また月の途中から始めても「実質あと使える額」が実際の口座残高と一致するようにするため |
| 使い始める前の利用分 | 初回精算のステップ 2 に未確定の `pre_start` 行を 1 行用意し、金額（0円を含む）を入力するまで確定不可とする | 画面の案内だけでは入力漏れが起こりやすく、計上を忘れると引き落とし予定額まで貯金へ回してしまうため |
| 下書き中のマスタ変更 | ウィザード再開時に下書きへ反映する。手動で変更した行は維持する（`refreshCostLines`） | マスタを修正したのに下書きが古いまま残る、といった不整合を利用者が意識せずに済むようにするため |
| ショートカットのカテゴリ指定 | カテゴリ名で指定する | ショートカット設定時に ID を調べる手間を省くため |
| 発生日の許容範囲 | 現サイクルの開始日〜当日。ショートカット経由は常に登録日とする | 確定済みサイクルの期間や未来日に記録されると、明細出力や 1日キャップの集計がずれるため |
| 同一給料期間内での再精算 | 禁止はせず、確認ダイアログで同意を求める（`SamePayPeriodNotAcknowledged`） | 定期支出の二重差し引きを防ぎつつ、土日祝で給料が前倒し支給された月に給料日前でも精算できるようにするため |
| 事前照合を伴う書き込み | ユースケース層で事前検証したうえで、DB トリガーでも再検証する。合計上限のみ割り込みによる超過を許容する | D1 では読みながら書くトランザクションを利用できないため |

あわせて、PR #24 の実装に合わせた調整（`cycle/` フォルダ、`UndoTarget`、`PreviousActuals`）も反映した。なお、円の演算（`classify`・`splitAt`・`ceilDivBy12`・`floorDivByDays`）および `PlainDate.daysUntil` については、`src/domain/money/yen.ts`・`src/domain/calendar/plain-date.ts` の実装を正とする。
