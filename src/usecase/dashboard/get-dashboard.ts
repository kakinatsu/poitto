import { Result } from "better-result";
import type { BudgetBox } from "../../domain/budget/budget-box";
import { buildDashboard, type CycleTotal, type DashboardView } from "../../domain/budget/dashboard";
import { settlementTargetDate } from "../../domain/calendar/payday";
import { PlainDate } from "../../domain/calendar/plain-date";
import type { CycleId } from "../../domain/ids";
import type { BudgetBoxRepository, Clock, DashboardRepository, SetupRepository } from "../ports";
import { type NotSetUp, requireSetup } from "../setup/require-setup";

export type DashboardDeps = {
  readonly setup: SetupRepository;
  readonly budgetBoxes: BudgetBoxRepository;
  readonly dashboard: DashboardRepository;
  readonly clock: Clock;
};

/** 画面に出すダッシュボード（要件 §5.1）。計算結果と枠のマスタを返す */
export type Dashboard = {
  readonly cycleId: CycleId;
  readonly today: PlainDate;
  readonly cycleStartedOn: PlainDate;
  readonly settlementTargetDate: PlainDate;
  readonly view: DashboardView;
  readonly fromSavingsTotal: CycleTotal;
  readonly budgetBoxes: readonly BudgetBox[];
};

/** 精算目安日が暦の範囲（9999-12-31）を超える。実際には起きないが、型の上で残る失敗 */
export type CalendarOutOfRange = { readonly type: "CalendarOutOfRange" };

/** GET /api/dashboard（要件 §5.1・§6 平時ダッシュボード、domain-design §3.6） */
export const getDashboard = (
  deps: DashboardDeps,
): Promise<Result<Dashboard, NotSetUp | CalendarOutOfRange>> =>
  Result.gen(async function* () {
    const { settings, cycle } = yield* Result.await(requireSetup(deps.setup));
    const today = PlainDate.fromInstant(deps.clock.now());
    const cycleStartedOn = PlainDate.fromInstant(cycle.startedAt);
    const target = settlementTargetDate(
      cycleStartedOn,
      settings.payday,
      settings.reminderOffsetDays,
    );
    if (target.isErr()) {
      return Result.err({ type: "CalendarOutOfRange" } satisfies CalendarOutOfRange);
    }
    const weekStart = PlainDate.later(PlainDate.weekStart(today), cycleStartedOn);
    const [budgetBoxes, { usage, fromSavingsTotal }] = await Promise.all([
      deps.budgetBoxes.list(),
      deps.dashboard.loadUsage(cycle.id, today, weekStart),
    ]);
    const view = buildDashboard({
      today,
      cycle,
      cycleStart: cycleStartedOn,
      settlementTargetDate: target.value,
      usage,
    });
    return Result.ok({
      cycleId: cycle.id,
      today,
      cycleStartedOn,
      settlementTargetDate: target.value,
      view,
      fromSavingsTotal,
      budgetBoxes,
    });
  });
