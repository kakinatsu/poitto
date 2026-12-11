// ユースケースが使う口（coding-guide §2.1、domain-design §6.1）。
// db と runtime がこの型を実装し、worker.ts で組み立てる。口はテーブルごとではなく、操作の単位で切る。
// 想定外の失敗（D1 に接続できない、DB の行がドメインの型の範囲の外など）は例外のままにし、api で 500 にする（coding-guide §4.4）。
import type { Result } from "better-result";
import type { CalendarTotal, CycleTotal } from "../domain/budget/dashboard";
import type { Instant } from "../domain/calendar/instant";
import type { PlainDate } from "../domain/calendar/plain-date";
import type { Category, CategoryWrite } from "../domain/category/category";
import type { OpenCycle } from "../domain/cycle/cycle";
import type { DebitTopUp, Expense, NewExpense } from "../domain/expense/expense";
import type { CategoryId, CycleId, Id, SettlementId } from "../domain/ids";
import type { BoundedYen } from "../domain/money/yen";
import type { NonEmptyText } from "../domain/non-empty-text";
import type { CostLine, PreviousActuals } from "../domain/recurring-cost/cost-line";
import type {
  RecurringCost,
  RecurringCostEntry,
  RecurringCostWrite,
} from "../domain/recurring-cost/recurring-cost";
import type { InitialSetup, Settings } from "../domain/settings/settings";
import type { SettlementResult } from "../domain/settlement/compute-settlement";
import type { ReadySettlement } from "../domain/settlement/ready-settlement";
import type { CurrentCycleTotals, SettlementDraft } from "../domain/settlement/settlement-draft";
import type { UndoPlan, UndoTarget } from "../domain/settlement/undo";

import type { Adjustments, StatementRows } from "../domain/statement/render-statement";

export interface StatementRepository {
  load(
    id: CycleId,
  ): Promise<{ readonly rows: StatementRows; readonly adjustments: Adjustments | null } | null>;
}

export interface Clock {
  now(): Instant;
}

/** セットアップ済みなら、設定と今のサイクルがそろってある（同じバッチで作るため。schema §3.1） */
export type SetupState = {
  readonly settings: Settings;
  readonly cycle: OpenCycle;
};

export interface SetupRepository {
  /** null はセットアップがまだ */
  load(): Promise<SetupState | null>;
  /** 設定と初回サイクルを 1 回のバッチで作る。どちらかがすでにあれば、何も書かずに AlreadySetUp */
  setUp(setup: InitialSetup): Promise<Result<SetupState, { readonly type: "AlreadySetUp" }>>;
}

export interface CategoryRepository {
  /** アーカイブ済みを含むすべて。並び順で返す */
  list(): Promise<readonly Category[]>;
  /** 一覧と、その一覧の版を、同じ時点の値として読む。版は一覧を書き換えるたびに増える */
  snapshot(): Promise<CategorySnapshot>;
  /**
   * 書き込みを 1 回のバッチで行い、書いた後のすべてを並び順で返す。
   * revision は、書き込みを決めるときに読んだ版。その後に別の書き込みで一覧が変わっていれば、何も書かずに CategoriesChanged を返す
   */
  save(
    writes: readonly CategoryWrite[],
    revision: number,
  ): Promise<Result<readonly Category[], CategoriesChanged | ShortcutDefaultCategoryArchived>>;
}

export type CategorySnapshot = {
  readonly categories: readonly Category[];
  /** 一覧の版（settings.category_revision）。読んだ値を save にそのまま渡すだけで、計算には使わない */
  readonly revision: number;
};

/** 一覧を読んで書き込みを決めた後に、別の書き込みで一覧が変わった。読み直してからやり直す */
export type CategoriesChanged = { readonly type: "CategoriesChanged" };
export type ShortcutDefaultCategoryArchived = { readonly type: "ShortcutDefaultCategoryArchived" };

export interface ExpenseRepository {
  /** サイクルの日次支出の合計（デビット払いと外部払いを合わせる） */
  cycleTotal(cycleId: CycleId): Promise<CycleTotal>;
  /** weekStart（月曜日）から 7 日間の日次支出の合計。サイクルをまたいで数える */
  weekTotal(weekStart: PlainDate): Promise<CalendarTotal>;
  insert(expense: NewExpense, now: Instant): Promise<Expense>;
  findShortcutByRequestId(clientRequestId: string): Promise<ShortcutExpenseRecord | null>;
  /** ID が競合しても支出を増やさず、登録済みの支出を返す */
  insertShortcut(
    expense: NewExpense,
    clientRequestId: string | null,
    now: Instant,
  ): Promise<
    | { readonly duplicated: false; readonly expense: Expense }
    | (ShortcutExpenseRecord & { readonly duplicated: true })
  >;
}

export type ShortcutExpenseRecord = {
  readonly expense: Expense;
  readonly categoryName: Category["name"];
};

/** ダッシュボードの集計（要件 §5.1）。サイクルの合計はサイクルで、今日・今週は発生日で集計する */
export type DashboardTotals = {
  readonly debitRecordedTotal: CycleTotal;
  readonly externalRecordedTotal: CycleTotal;
  readonly topUpTotal: CycleTotal;
  /** カテゴリごとの今のサイクルの合計。支出が無いカテゴリは含まない */
  readonly spentByCategory: ReadonlyMap<CategoryId, CycleTotal>;
  /** 1日キャップの対象カテゴリの、今日と今週（月〜日）の合計 */
  readonly dailyCapToday: CalendarTotal;
  readonly dailyCapWeek: CalendarTotal;
};

export interface DashboardRepository {
  loadTotals(cycleId: CycleId, today: PlainDate, weekStart: PlainDate): Promise<DashboardTotals>;
}

export type RecurringCostsChanged = { readonly type: "RecurringCostsChanged" };

export interface RecurringCostRepository {
  /** アーカイブ済みを含む全件。下書きに使うときは archivedAt が null の項目だけを選ぶ */
  list(): Promise<readonly RecurringCostEntry[]>;
  snapshot(): Promise<{ readonly costs: readonly RecurringCostEntry[]; readonly revision: number }>;
  save(
    writes: readonly RecurringCostWrite[],
    revision: number,
  ): Promise<Result<readonly RecurringCostEntry[], RecurringCostsChanged>>;
}

export type SettingsUpdateError =
  | { readonly type: "CategoryNotFound" }
  | { readonly type: "CategoryArchived" };

export interface SettingsRepository {
  /** 既定カテゴリが存在し使用中であることを、書き込み時点で確かめる */
  save(settings: Settings, now: Instant): Promise<Result<Settings, SettingsUpdateError>>;
}

export type DraftContext = SetupState & {
  readonly draft: StoredDraft | null;
  readonly recurringCostRevision: number;
  readonly activeCosts: readonly RecurringCost[];
  /** null は完了済みの精算がまだ無い。完了済みの明細が 0 件の場合は空の Map。 */
  readonly previous: PreviousActuals | null;
  readonly totals: CurrentCycleTotals;
  readonly externalByCategory: readonly {
    readonly categoryId: CategoryId;
    readonly total: BoundedYen;
  }[];
};

export type StoredDraft = SettlementDraft & {
  readonly id: SettlementId;
  readonly extraIncomeMemo: NonEmptyText | null;
};

export type DraftStepWrite =
  | {
      readonly step: 1;
      readonly salary: BoundedYen;
      readonly extraIncome: BoundedYen;
      readonly extraIncomeMemo: NonEmptyText | null;
    }
  | { readonly step: 2; readonly lines: readonly CostLine[] }
  | { readonly step: 3; readonly balance: BoundedYen }
  | { readonly step: 4; readonly recordedTotal: BoundedYen; readonly actual: BoundedYen };

export type CompletionWrite = {
  draft: StoredDraft;
  originalLines: readonly CostLine[];
  debitChangeCount: number;
  recordedTotal: BoundedYen;
  ready: ReadySettlement;
  context: DraftContext;
  result: SettlementResult;
  now: Instant;
};

export type UndoContext = {
  target: UndoTarget;
  nextCycleId: CycleId;
  expenseCount: number;
  topUpCount: number;
};

export type SavedTransfer = import("../domain/settlement/transfer").Transfer & {
  readonly id: Id<"Transfer">;
  readonly checkedAt: Instant | null;
};
export type SettlementHistoryEntry = {
  readonly id: SettlementId;
  readonly cycleId: CycleId;
  readonly completedAt: Instant;
  readonly input: {
    readonly salary: BoundedYen;
    readonly extraIncome: BoundedYen;
    readonly extraIncomeMemo: NonEmptyText | null;
    readonly costLines: readonly CostLine[];
    readonly debitActualBalance: BoundedYen;
    readonly external: { readonly recordedTotal: BoundedYen; readonly actual: BoundedYen };
    readonly nextVariableBudget: BoundedYen;
  };
  readonly result: Omit<SettlementResult, "transfers">;
  readonly transfers: readonly SavedTransfer[];
};
export interface SettlementRepository {
  listCompleted(): Promise<readonly SettlementHistoryEntry[]>;
  setTransferCheck(
    id: SettlementId,
    transferId: Id<"Transfer">,
    at: Instant | null,
  ): Promise<SavedTransfer | "settlement" | "transfer">;
  complete(write: CompletionWrite): Promise<readonly number[] | null>;
  latestUndoContext(): Promise<UndoContext | null>;
  undo(plan: UndoPlan, nextCycleId: CycleId): Promise<boolean>;
  /** 下書き・マスタ・日次の合計を 1 つの読み取り時点として組み立てる。 */
  loadDraftContext(): Promise<DraftContext | null>;
  /** 新規下書きと初期行を原子的に作る。別リクエストが先に作成済みなら何もしない。 */
  startDraft(cycleId: CycleId, lines: readonly CostLine[], now: Instant): Promise<void>;
  /** 対象のステップだけを更新する。対象が消えたか Step 4 の合計が変わった場合は何も書かない。 */
  saveDraft(id: SettlementId, cycleId: CycleId, write: DraftStepWrite): Promise<boolean>;
}

export interface RecordRepository {
  listExpenses(cycle: OpenCycle): Promise<Expense[]>;
  listTopUps(cycle: OpenCycle): Promise<DebitTopUp[]>;
  findExpense(cycle: OpenCycle, id: Expense["id"]): Promise<Expense | null>;
  findTopUp(cycle: OpenCycle, id: DebitTopUp["id"]): Promise<DebitTopUp | null>;
  updateExpense(
    cycle: OpenCycle,
    id: Expense["id"],
    patch: Partial<Pick<Expense, "occurredOn" | "amount" | "memo" | "paymentKind" | "categoryId">>,
    now: Instant,
  ): Promise<Expense | null>;
  updateTopUp(
    cycle: OpenCycle,
    id: DebitTopUp["id"],
    patch: Partial<Pick<DebitTopUp, "occurredOn" | "amount" | "memo">>,
    now: Instant,
  ): Promise<DebitTopUp | null>;
  insertTopUp(
    cycle: OpenCycle,
    values: Pick<DebitTopUp, "occurredOn" | "amount" | "memo">,
    now: Instant,
  ): Promise<DebitTopUp>;
  deleteExpense(cycle: OpenCycle, id: Expense["id"]): Promise<boolean>;
  deleteTopUp(cycle: OpenCycle, id: DebitTopUp["id"]): Promise<boolean>;
  topUpTotal(cycle: OpenCycle): Promise<CycleTotal>;
}

export type PushSubscriptionRecord = {
  readonly endpoint: string;
  readonly keys: { readonly p256dh: string; readonly auth: string };
};

export interface ReminderRepository {
  save(subscription: PushSubscriptionRecord, at: Instant): Promise<void>;
  remove(endpoint: string): Promise<void>;
  removeExpired(subscription: PushSubscriptionRecord): Promise<void>;
  list(): Promise<readonly PushSubscriptionRecord[]>;
  latestCompletion(): Promise<{ cycleId: CycleId; at: Instant } | null>;
  startReflection(cycleId: CycleId): Promise<void>;
  claimReflection(cycleId: CycleId, endpoint: string): Promise<boolean>;
  retryReflection(cycleId: CycleId, endpoint: string): Promise<void>;
}

export type PushSender = (
  subscription: PushSubscriptionRecord,
  message: string,
) => Promise<"sent" | "expired">;
