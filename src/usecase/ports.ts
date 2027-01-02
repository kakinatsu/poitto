import type { Result } from "better-result";
import type { BudgetBox, BudgetBoxWrite, CycleBudgetBox } from "../domain/budget/budget-box";
import type { BoxUsage, CalendarTotal, CycleTotal } from "../domain/budget/dashboard";
import type { Instant } from "../domain/calendar/instant";
import type { PlainMonth } from "../domain/calendar/month";
import type { PlainDate } from "../domain/calendar/plain-date";
import type { Card, CardWrite } from "../domain/card/card";
import type { Category, CategoryWrite } from "../domain/category/category";
import type { OpenCycle } from "../domain/cycle/cycle";
import type { Expense, ExpenseSource } from "../domain/expense/expense";
import type { SpentAmount } from "../domain/expense/spent-amount";
import type {
  BudgetBoxId,
  CategoryId,
  CycleId,
  ExpenseId,
  Id,
  RecurringCostId,
  SettlementId,
} from "../domain/ids";
import type { BoundedYen, NonNegativeYen, Yen } from "../domain/money/yen";
import type { NonEmptyText } from "../domain/non-empty-text";
import type {
  PlanBudgetBoxAmountInput,
  PreviousSettlementSnapshot,
} from "../domain/plan/monthly-plan";
import type { ReserveHistory } from "../domain/recurring-cost/charged-cost";
import type {
  ConfirmedCostLine,
  CostLine,
  PreviousActuals,
} from "../domain/recurring-cost/cost-line";
import type {
  RecurringCostEntry,
  RecurringCostWrite,
} from "../domain/recurring-cost/recurring-cost";
import type { InitialSetup, Settings } from "../domain/settings/settings";
import type { Balances } from "../domain/settlement/balances";
import type { BudgetLeftover } from "../domain/settlement/budget-leftover";
import type { SettlementResult } from "../domain/settlement/compute-settlement";
import type { CheckedTransfer } from "../domain/settlement/previous-outflow";
import type { SettlementDraft } from "../domain/settlement/settlement-draft";
import type { Transfer } from "../domain/settlement/transfer";
import type { UndoPlan, UndoTarget } from "../domain/settlement/undo";
import type { StatementRow } from "../domain/statement/render-statement";

/** 今の時刻（UTC エポックミリ秒）。テストで固定の時刻を渡すために口にする */
export type Clock = {
  now(): Instant;
};

/** 初回セットアップの状態。サイクルと予算の枠は必ず開いているものが 1 件ある前提 */
export type SetupState = {
  readonly settings: Settings;
  readonly cycle: OpenCycle;
};

/** 初回セットアップの実行結果 */
export type SetUpResult = {
  readonly settings: Settings;
  readonly budgetBoxes: readonly BudgetBox[];
  readonly cards: readonly Card[];
  readonly cycle: OpenCycle;
};

export interface SetupRepository {
  load(): Promise<SetupState | null>;
  setUp(setup: InitialSetup): Promise<Result<SetUpResult, { readonly type: "AlreadySetUp" }>>;
}

export type BudgetBoxSnapshot = {
  readonly boxes: readonly BudgetBox[];
  readonly revision: number;
};

export type BudgetBoxesChanged = { readonly type: "BudgetBoxesChanged" };

export interface BudgetBoxRepository {
  list(): Promise<readonly BudgetBox[]>;
  snapshot(): Promise<BudgetBoxSnapshot>;
  save(
    writes: readonly BudgetBoxWrite[],
    revision: number,
  ): Promise<Result<readonly BudgetBox[], BudgetBoxesChanged>>;
}

export type CategorySnapshot = {
  readonly categories: readonly Category[];
  readonly revision: number;
};

export type CategoriesChanged = { readonly type: "CategoriesChanged" };

export type ShortcutDefaultCategoryArchived = { readonly type: "ShortcutDefaultCategoryArchived" };

export interface CategoryRepository {
  list(): Promise<readonly Category[]>;
  snapshot(): Promise<CategorySnapshot>;
  save(
    writes: readonly CategoryWrite[],
    revision: number,
  ): Promise<Result<readonly Category[], CategoriesChanged | ShortcutDefaultCategoryArchived>>;
}

export type RecurringCostSnapshot = {
  readonly costs: readonly RecurringCostEntry[];
  readonly revision: number;
};

export type RecurringCostsChanged = { readonly type: "RecurringCostsChanged" };

export interface RecurringCostRepository {
  list(): Promise<readonly RecurringCostEntry[]>;
  snapshot(): Promise<RecurringCostSnapshot>;
  save(
    writes: readonly RecurringCostWrite[],
    revision: number,
  ): Promise<Result<readonly RecurringCostEntry[], RecurringCostsChanged>>;
}

export type CardSnapshot = {
  readonly cards: readonly Card[];
  readonly revision: number;
};

export type CardsChanged = { readonly type: "CardsChanged" };

export interface CardRepository {
  list(): Promise<readonly Card[]>;
  snapshot(): Promise<CardSnapshot>;
  save(
    writes: readonly CardWrite[],
    revision: number,
  ): Promise<Result<readonly Card[], CardsChanged>>;
}

export interface SettingsRepository {
  save(
    values: Settings,
    now: Instant,
  ): Promise<
    Result<Settings, { readonly type: "CategoryNotFound" } | { readonly type: "CategoryArchived" }>
  >;
}

export type NewExpense = {
  readonly cycleId: CycleId;
  readonly occurredOn: PlainDate;
  readonly spent: SpentAmount;
  readonly categoryId: CategoryId;
  readonly memo: NonEmptyText | null;
  readonly fromSavings: boolean;
  readonly source: ExpenseSource;
};

export type ShortcutExpenseRecord = {
  readonly expense: Expense;
  readonly categoryName: NonEmptyText;
};

export type ShortcutInsertResult =
  | { readonly duplicated: false; readonly expense: Expense }
  | { readonly duplicated: true; readonly expense: Expense; readonly categoryName: NonEmptyText };

export interface ExpenseRepository {
  cycleTotal(cycleId: CycleId): Promise<CycleTotal>;
  weekTotal(weekStart: PlainDate): Promise<CalendarTotal>;
  insert(expense: NewExpense, now: Instant): Promise<Expense>;
  findShortcutByRequestId(clientRequestId: NonEmptyText): Promise<ShortcutExpenseRecord | null>;
  insertShortcut(
    expense: NewExpense,
    clientRequestId: NonEmptyText | null,
    now: Instant,
  ): Promise<ShortcutInsertResult>;
}

export type ExpenseUpdate = {
  readonly occurredOn?: PlainDate;
  readonly spent?: SpentAmount;
  readonly categoryId?: CategoryId;
  readonly memo?: NonEmptyText | null;
  readonly fromSavings?: boolean;
};

export interface RecordRepository {
  findExpense(cycle: OpenCycle, id: ExpenseId): Promise<Expense | null>;
  listExpenses(cycle: OpenCycle): Promise<readonly Expense[]>;
  updateExpense(
    cycle: OpenCycle,
    id: ExpenseId,
    patch: ExpenseUpdate,
    now: Instant,
  ): Promise<Expense | null>;
  deleteExpense(cycle: OpenCycle, id: ExpenseId): Promise<boolean>;
}

export type DashboardUsage = {
  readonly usage: ReadonlyMap<BudgetBoxId, BoxUsage>;
  readonly fromSavingsTotal: CycleTotal;
};

export interface DashboardRepository {
  loadUsage(cycleId: CycleId, today: PlainDate, weekStart: PlainDate): Promise<DashboardUsage>;
}

/** 精算の下書き（DB の行と 1 対 1 の項目を追加） */
export type StoredDraft = SettlementDraft & {
  readonly draftStartedAt: Instant;
  readonly id: SettlementId;
  readonly extraIncomeMemo: NonEmptyText | null;
};

export type CheckedOutflowRecord = CheckedTransfer & {
  readonly id: Id<"Transfer">;
  readonly checkedAt: Instant;
};

export type DraftContext = {
  readonly settings: Settings;
  readonly budgetBoxRevision: number;
  readonly recurringCostRevision: number;
  readonly cardRevision: number;
  readonly cycle: OpenCycle;
  readonly budgetBoxes: readonly BudgetBox[];
  readonly recurringCosts: readonly RecurringCostEntry[];
  readonly cards: readonly Card[];
  readonly draft: StoredDraft | null;
  readonly expenseTotal: CycleTotal;
  readonly fromSavingsTotal: CycleTotal;
  readonly previousSettlementId: SettlementId | null;
  readonly previousActuals: PreviousActuals;
  readonly checkedOutflows: readonly CheckedOutflowRecord[];
  readonly reserveHistory: ReserveHistory;
};

export type DraftStepWrite =
  | {
      readonly step: 1;
      readonly salary: BoundedYen;
      readonly extraIncome: BoundedYen;
      readonly extraIncomeMemo: NonEmptyText | null;
    }
  | { readonly step: 2; readonly lines: readonly CostLine[] }
  | {
      readonly step: 3;
      readonly balances: Balances;
      readonly unreflectedCosts: readonly RecurringCostId[];
    };

export type CompleteSettlementCommand = {
  readonly payMonth: PlainMonth | null;
  readonly context: DraftContext;
  readonly draft: StoredDraft;
  readonly originalLines: readonly CostLine[];
  readonly balances: Balances;
  readonly unreflectedCosts: readonly RecurringCostId[];
  readonly atChangeCount: number;
  readonly nextBoxes: readonly CycleBudgetBox[];
  readonly nextVariableBudget: BoundedYen;
  readonly result: SettlementResult;
  readonly now: Instant;
};

export type SavedTransfer = Transfer & {
  readonly id: Id<"Transfer">;
  readonly checkedAt: Instant | null;
};

/** 確定の書き込みのあとに読み出した値 */
export type SavedCompletion = Pick<CompletedSettlementRecord, "transfers" | "budgetLeftover">;

export type CompletedSettlementRecord = {
  readonly payMonth: PlainMonth | null;
  readonly id: SettlementId;
  readonly cycleId: CycleId;
  readonly startedAt: Instant;
  readonly completedAt: Instant;
  readonly input: {
    readonly salary: BoundedYen;
    readonly extraIncome: BoundedYen;
    readonly extraIncomeMemo: NonEmptyText | null;
    readonly costLines: readonly ConfirmedCostLine[];
    readonly balances: Balances;
    readonly nextVariableBudget: BoundedYen;
  };
  readonly result: Omit<SettlementResult, "transfers">;
  readonly budgetLeftover: BudgetLeftover;
  readonly transfers: readonly SavedTransfer[];
};

export type CompletedSettlementList = {
  readonly settlements: readonly CompletedSettlementRecord[];
  /** 使い始めてからの「貯金から出した額」の累計（今のサイクル分も含む） */
  readonly fromSavingsTotal: NonNegativeYen;
};

export type UndoContext = {
  readonly target: UndoTarget;
  readonly nextCycleId: CycleId;
  readonly expenseCount: number;
};

export interface SettlementRepository {
  loadDraftContext(): Promise<DraftContext | null>;
  startDraft(cycleId: CycleId, lines: readonly CostLine[], now: Instant): Promise<void>;
  saveDraft(id: SettlementId, cycleId: CycleId, write: DraftStepWrite): Promise<boolean>;
  complete(command: CompleteSettlementCommand): Promise<SavedCompletion | null>;
  latestUndoContext(): Promise<UndoContext | null>;
  undo(plan: UndoPlan, nextCycleId: CycleId): Promise<boolean>;
  listCompleted(): Promise<CompletedSettlementList>;
  setTransferCheck(
    id: SettlementId,
    transferId: Id<"Transfer">,
    checkedAt: Instant | null,
  ): Promise<SavedTransfer | "settlement" | "transfer">;
}

export type StatementData = {
  readonly rows: readonly StatementRow[];
  readonly adjustment: Yen | null;
};

export interface StatementRepository {
  load(cycleId: CycleId): Promise<StatementData | null>;
}

export type PushSubscription = {
  readonly endpoint: string;
  readonly keys: { readonly p256dh: string; readonly auth: string };
};

export type PushSender = (
  subscription: PushSubscription,
  message: string,
) => Promise<"sent" | "expired">;

export interface ReminderRepository {
  save(subscription: PushSubscription, at: Instant): Promise<void>;
  remove(endpoint: string): Promise<void>;
  removeExpired(subscription: PushSubscription): Promise<void>;
  list(): Promise<readonly PushSubscription[]>;
  latestCompletion(): Promise<{ readonly cycleId: CycleId; readonly at: Instant } | null>;
  startReflection(cycleId: CycleId): Promise<void>;
  claimReflection(cycleId: CycleId, endpoint: string): Promise<boolean>;
  retryReflection(cycleId: CycleId, endpoint: string): Promise<void>;
}

export type PlanSnapshot = {
  readonly settings: Settings;
  readonly budgetBoxRevision: number;
  readonly cycleStartedAt: Instant;
  readonly budgetBoxes: readonly BudgetBox[];
  readonly recurringCosts: readonly RecurringCostEntry[];
  readonly previousSettlement: PreviousSettlementSnapshot | null;
};

export type PlanSaveWrite = {
  readonly defaultSalary: BoundedYen;
  readonly budgetBoxes: readonly PlanBudgetBoxAmountInput[];
  readonly revision: number;
  readonly now: Instant;
};

export interface PlanRepository {
  load(): Promise<PlanSnapshot | null>;
  save(write: PlanSaveWrite): Promise<Result<void, BudgetBoxesChanged>>;
}
