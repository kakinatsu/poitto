// contract で検証した値を、ドメインの型に変換する（coding-guide §2.2・§4.6）。
// contract の範囲はドメインの型の範囲と同じなので（test/integration/contract-domain.test.ts で照合）、ここでは失敗しない。
// 失敗したら contract と domain の食い違いなので、例外にして 500 にする（coding-guide §4.4）。
import type { Result } from "better-result";
import type { UpdateRecurringCostsRequest } from "../contract/recurring-cost";
import type { UpdateSettingsRequest } from "../contract/settings";
import { IntervalMonths, Month, Year } from "../domain/calendar/month";
import { DayOfMonth, OffsetDays } from "../domain/calendar/payday";
import { PlainDate } from "../domain/calendar/plain-date";
import { type SpentAmount, spentAmount } from "../domain/expense/spent-amount";
import { type Id, Id as IdOps } from "../domain/ids";
import { RatioBp } from "../domain/money/ratio-bp";
import { type BoundedYen, type PositiveBoundedYen, Yen } from "../domain/money/yen";
import { NonEmptyText } from "../domain/non-empty-text";
import type {
  RecurringCostDetails,
  RecurringCostInput,
} from "../domain/recurring-cost/recurring-cost";
import { ReserveSchedule } from "../domain/recurring-cost/reserve-schedule";
import type { Settings } from "../domain/settings/settings";
import type { SweepRule } from "../domain/settlement/sweep-rule";

const converted = <T, E>(result: Result<T, E>, what: string): T => {
  if (result.isErr()) {
    throw new Error(
      `contract を通った値をドメインの型にできません（${what}）: ${JSON.stringify(result.error)}`,
    );
  }
  return result.value;
};

export const toId = <K extends string>(n: number): Id<K> => converted(IdOps.of<K>(n), "id");

export const toAmount = (n: number): BoundedYen => converted(Yen.input.nonNegative(n), "amount");

export const toPositiveAmount = (n: number): PositiveBoundedYen =>
  converted(Yen.input.positive(n), "amount");

export const toSpentAmount = (amount: number, pointsUsed: number): SpentAmount =>
  converted(spentAmount(toAmount(amount), toAmount(pointsUsed)), "spentAmount");

export const toDayOfMonth = (n: number): DayOfMonth => converted(DayOfMonth.of(n), "dayOfMonth");

export const toText = (s: string): NonEmptyText => converted(NonEmptyText.of(s), "text");

/** contract の plainDate は YYYY-MM-DD の実在する日付だけを通す */
export const toPlainDate = (s: string): PlainDate =>
  converted(
    PlainDate.of(Number(s.slice(0, 4)), Number(s.slice(5, 7)), Number(s.slice(8, 10))),
    "date",
  );

type CostInput = UpdateRecurringCostsRequest["recurringCosts"][number];

const costDetails = (input: CostInput): RecurringCostDetails => {
  const common = {
    name: toText(input.name),
    costGroup: input.costGroup,
    chargeDay: toDayOfMonth(input.chargeDay),
  };
  switch (input.kind) {
    case "fixed":
      return { ...common, kind: input.kind, amount: toAmount(input.amount) };
    case "annual_reserve":
      return {
        ...common,
        kind: input.kind,
        chargeAmount: toPositiveAmount(input.chargeAmount),
        schedule: converted(
          ReserveSchedule.of({
            intervalMonths: converted(IntervalMonths.of(input.intervalMonths), "intervalMonths"),
            renewalMonth: converted(Month.of(input.renewalMonth), "month"),
            renewalYear:
              input.renewalYear === null ? null : converted(Year.of(input.renewalYear), "year"),
          }),
          "reserveSchedule",
        ),
      };
    case "variable":
    case "occasional":
      return {
        ...common,
        kind: input.kind,
        referenceAmount: input.referenceAmount === null ? null : toAmount(input.referenceAmount),
      };
  }
};

export const toRecurringCostInput = (input: CostInput): RecurringCostInput => ({
  id: input.id === null ? null : toId<"RecurringCost">(input.id),
  details: costDetails(input),
  archived: input.archived,
});

const toSweepRule = (rule: UpdateSettingsRequest["sweepRule"]): SweepRule => {
  switch (rule.kind) {
    case "savings_only":
      return { kind: rule.kind };
    case "fixed":
      return { kind: rule.kind, label: toText(rule.label), amount: toPositiveAmount(rule.amount) };
    case "ratio":
      return {
        kind: rule.kind,
        label: toText(rule.label),
        ratio: converted(RatioBp.of(rule.ratioBp), "ratio"),
      };
  }
};

export const toSettings = (input: UpdateSettingsRequest): Settings => ({
  payday: toDayOfMonth(input.payday),
  reminderOffsetDays: converted(OffsetDays.of(input.reminderOffsetDays), "offsetDays"),
  defaultSalary: toAmount(input.defaultSalary),
  pushEnabled: input.pushEnabled,
  shortcutDefaultCategoryId:
    input.shortcutDefaultCategoryId === null
      ? null
      : toId<"Category">(input.shortcutDefaultCategoryId),
  sweepRule: toSweepRule(input.sweepRule),
});
