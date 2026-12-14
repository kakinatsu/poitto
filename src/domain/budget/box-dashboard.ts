import { isWeekday, weekdaysBetween } from "../calendar/holidays";
import { PlainDate } from "../calendar/plain-date";
import type { Id } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";

type BudgetBoxId = Id<"BudgetBox">;
type Master = { readonly id: BudgetBoxId; readonly name: NonEmptyText };
export type BudgetBox = Master &
  (
    | { readonly kind: "weekday"; readonly dailyAmount: BoundedYen }
    | { readonly kind: "period"; readonly cycleAmount: BoundedYen }
  );
export type CycleBudgetBox = {
  readonly budgetBoxId: BudgetBoxId;
  readonly cycleAmount: BoundedYen;
} & ({ readonly kind: "weekday"; readonly dailyAmount: BoundedYen } | { readonly kind: "period" });
export const cycleBudgetBox = (
  box: BudgetBox,
  start: PlainDate,
  target: PlainDate,
): CycleBudgetBox => {
  if (box.kind === "period")
    return { kind: box.kind, budgetBoxId: box.id, cycleAmount: box.cycleAmount };
  const weekdays =
    weekdaysBetween({ from: start, to: target }) - Number(start <= target && isWeekday(target));
  return {
    kind: box.kind,
    budgetBoxId: box.id,
    dailyAmount: box.dailyAmount,
    cycleAmount: (box.dailyAmount * weekdays) as BoundedYen,
  };
};
export const weekAllowance = (remaining: Yen, weekStart: PlainDate, target: PlainDate): Yen => {
  const days = target - weekStart;
  const inWeek = 8 - PlainDate.dayOfWeek(weekStart);
  if (days <= inWeek) return remaining;
  // 積が安全整数を超える場合にも、負の額を含めて床関数を正確に求める。
  const product = BigInt(remaining) * BigInt(inWeek);
  const divisor = BigInt(days);
  return Number(product / divisor - BigInt(product % divisor < 0n)) as Yen;
};
type BoxUsage = {
  readonly cycleTotal: BoundedYen;
  readonly todayTotal: BoundedYen;
  readonly sinceWeekStartTotal: BoundedYen;
};
type DashboardInput = {
  readonly today: PlainDate;
  readonly cycle: { readonly boxes: readonly CycleBudgetBox[] };
  readonly cycleStart: PlainDate;
  readonly settlementTargetDate: PlainDate;
  readonly usage: ReadonlyMap<BudgetBoxId, BoxUsage>;
};
export const buildDashboard = (input: DashboardInput) => ({
  settlementDue: input.today >= input.settlementTargetDate,
  boxes: input.cycle.boxes.map((box) => {
    const usage = input.usage.get(box.budgetBoxId) ?? {
      cycleTotal: Yen.zero,
      todayTotal: Yen.zero,
      sinceWeekStartTotal: Yen.zero,
    };
    const cycleRemaining = Yen.linear([box.cycleAmount], [usage.cycleTotal]);
    if (box.kind === "weekday")
      return {
        ...box,
        cycleRemaining,
        today: isWeekday(input.today)
          ? {
              kind: "weekday" as const,
              remaining: Yen.linear([box.dailyAmount], [usage.todayTotal]),
            }
          : { kind: "not_weekday" as const },
      };
    const monday = PlainDate.weekStart(input.today);
    const allowance = weekAllowance(
      Yen.linear([box.cycleAmount, usage.sinceWeekStartTotal], [usage.cycleTotal]),
      monday < input.cycleStart ? input.cycleStart : monday,
      input.settlementTargetDate,
    );
    return {
      ...box,
      cycleRemaining,
      weekAllowance: allowance,
      weekRemaining: (allowance - usage.sinceWeekStartTotal) as Yen,
    };
  }),
});
