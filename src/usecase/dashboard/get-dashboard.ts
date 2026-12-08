import { Result } from "better-result";
import { buildDashboard, type DashboardView } from "../../domain/budget/dashboard";
import { settlementTargetDate } from "../../domain/calendar/payday";
import { PlainDate } from "../../domain/calendar/plain-date";
import type { CategoryId } from "../../domain/ids";
import { type BoundedYen, Yen } from "../../domain/money/yen";
import type { NonEmptyText } from "../../domain/non-empty-text";
import type { CategoryRepository, Clock, DashboardRepository, SetupRepository } from "../ports";
import { type NotSetUp, requireSetup } from "../setup/require-setup";

export type DashboardDeps = {
  readonly setup: SetupRepository;
  readonly categories: CategoryRepository;
  readonly dashboard: DashboardRepository;
  readonly clock: Clock;
};

/** 画面に出すダッシュボード（要件 §5.1）。計算の結果に、表示に要る設定の値を添える */
export type Dashboard = {
  readonly today: PlainDate;
  readonly cycleStartedOn: PlainDate;
  readonly settlementTargetDate: PlainDate;
  readonly externalPaymentLabel: NonEmptyText;
  /** 個別枠を設定した、使っているカテゴリ。並び順はカテゴリの並び順 */
  readonly categoryLimits: readonly { readonly id: CategoryId; readonly cycleLimit: BoundedYen }[];
  readonly dailyCapAmount: BoundedYen | null;
  readonly view: DashboardView;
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
    const categories = await deps.categories.list();
    const totals = await deps.dashboard.loadTotals(cycle.id, today, PlainDate.weekStart(today));
    // 個別枠を表示するのは、使っているカテゴリで、枠を設定したものだけ（要件 §5.1）
    const categoryLimits = categories.flatMap((c) =>
      c.archivedAt === null && c.cycleLimit !== null
        ? [{ id: c.id, cycleLimit: c.cycleLimit }]
        : [],
    );
    const view = buildDashboard({
      today,
      cycle,
      settlementTargetDate: target.value,
      debitRecordedTotal: totals.debitRecordedTotal,
      externalRecordedTotal: totals.externalRecordedTotal,
      topUpTotal: totals.topUpTotal,
      categories: categoryLimits.map((c) => ({
        categoryId: c.id,
        budget: c.cycleLimit,
        spent: totals.spentByCategory.get(c.id) ?? Yen.zero,
      })),
      dailyCap:
        settings.dailyCapAmount === null
          ? null
          : {
              cap: settings.dailyCapAmount,
              todaySpent: totals.dailyCapToday,
              weekSpent: totals.dailyCapWeek,
            },
    });
    return Result.ok({
      today,
      cycleStartedOn,
      settlementTargetDate: target.value,
      externalPaymentLabel: settings.externalPaymentLabel,
      categoryLimits,
      dailyCapAmount: settings.dailyCapAmount,
      view,
    });
  });
