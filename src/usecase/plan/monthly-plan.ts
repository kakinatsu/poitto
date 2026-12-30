import { Result } from "better-result";
import type { BudgetBox } from "../../domain/budget/budget-box";
import { PlainDate } from "../../domain/calendar/plain-date";
import type { BoundedYen } from "../../domain/money/yen";
import {
  applyPlanBudgetBoxAmounts,
  computeMonthlyPlan,
  computePreviousPlanActual,
  type MonthlyPlan,
  type MonthlyPlanError,
  type PlanBudgetBoxAmountInput,
  type PlanBudgetBoxError,
  type PreviousActualError,
  type PreviousPlanActual,
} from "../../domain/plan/monthly-plan";
import type { BudgetBoxesChanged, Clock, PlanRepository, PlanSnapshot } from "../ports";
import type { NotSetUp } from "../setup/require-setup";

export type PlanDeps = {
  readonly plan: PlanRepository;
  readonly clock: Clock;
};

export type PlanInput = {
  readonly defaultSalary: BoundedYen;
  readonly budgetBoxes: readonly PlanBudgetBoxAmountInput[];
};

export type PlanView = {
  readonly plan: MonthlyPlan;
  readonly budgetBoxes: readonly BudgetBox[];
  readonly previousActual: PreviousPlanActual | null;
};

export type GetPlanError = NotSetUp | MonthlyPlanError | PreviousActualError;
export type PreviewPlanError = GetPlanError | PlanBudgetBoxError;
export type UpdatePlanError = PreviewPlanError | BudgetBoxesChanged;

const buildPlanView = (
  snapshot: PlanSnapshot,
  salary: BoundedYen,
  budgetBoxes: readonly BudgetBox[],
  today: PlainDate,
): Result<PlanView, MonthlyPlanError | PreviousActualError> =>
  Result.gen(function* () {
    const plan = yield* computeMonthlyPlan({
      today,
      cycleStart: PlainDate.fromInstant(snapshot.cycleStartedAt),
      payday: snapshot.settings.payday,
      reminderOffsetDays: snapshot.settings.reminderOffsetDays,
      salary,
      recurringCosts: snapshot.recurringCosts,
      budgetBoxes,
    });
    const previousActual =
      snapshot.previousSettlement === null
        ? null
        : yield* computePreviousPlanActual(snapshot.previousSettlement);
    return Result.ok({ plan, budgetBoxes, previousActual });
  });

/** GET /api/plan：保存済みの値で 1か月の計画を計算する */
export const getPlan = async (deps: PlanDeps): Promise<Result<PlanView, GetPlanError>> => {
  const snapshot = await deps.plan.load();
  if (snapshot === null) {
    return Result.err({ type: "NotSetUp" } satisfies NotSetUp);
  }
  const today = PlainDate.fromInstant(deps.clock.now());
  return buildPlanView(snapshot, snapshot.settings.defaultSalary, snapshot.budgetBoxes, today);
};

/** POST /api/plan/preview：編集中の給料と枠の額で保存せずに計算する */
export const previewPlan = (
  deps: PlanDeps,
  input: PlanInput,
): Promise<Result<PlanView, PreviewPlanError>> =>
  Result.gen(async function* () {
    const snapshot = await deps.plan.load();
    if (snapshot === null) {
      return Result.err({ type: "NotSetUp" } satisfies NotSetUp);
    }
    const updatedBoxes = yield* applyPlanBudgetBoxAmounts(snapshot.budgetBoxes, input.budgetBoxes);
    const today = PlainDate.fromInstant(deps.clock.now());
    return buildPlanView(snapshot, input.defaultSalary, updatedBoxes, today);
  });

/** PUT /api/plan：給料の見込みとすべての枠の額を 1 回の書き込みでまとめて保存する */
export const updatePlan = (
  deps: PlanDeps,
  input: PlanInput,
): Promise<Result<PlanView, UpdatePlanError>> =>
  Result.gen(async function* () {
    const snapshot = await deps.plan.load();
    if (snapshot === null) {
      return Result.err({ type: "NotSetUp" } satisfies NotSetUp);
    }
    const updatedBoxes = yield* applyPlanBudgetBoxAmounts(snapshot.budgetBoxes, input.budgetBoxes);
    const now = deps.clock.now();
    const today = PlainDate.fromInstant(now);
    const view = yield* buildPlanView(snapshot, input.defaultSalary, updatedBoxes, today);
    yield* Result.await(
      deps.plan.save({
        defaultSalary: input.defaultSalary,
        budgetBoxes: input.budgetBoxes,
        revision: snapshot.budgetBoxRevision,
        now,
      }),
    );
    return Result.ok(view);
  });
