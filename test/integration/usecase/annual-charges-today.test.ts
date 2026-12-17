// 年払いの引き落とし日当日の判定（Issue #122）。DB を使わない純粋な関数だが、usecase のテストの置き場にそろえる
import { describe, expect, it } from "vitest";
import { Month } from "../../../src/domain/calendar/month";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { PlainDate } from "../../../src/domain/calendar/plain-date";
import { Id } from "../../../src/domain/ids";
import { Yen } from "../../../src/domain/money/yen";
import { NonEmptyText } from "../../../src/domain/non-empty-text";
import { type CostLine, initialCostLines } from "../../../src/domain/recurring-cost/cost-line";
import type { RecurringCost } from "../../../src/domain/recurring-cost/recurring-cost";
import { annualChargesToday } from "../../../src/usecase/settlement/settlement-draft";

const annual = (id: number, chargeDay: number, renewalMonth: number): RecurringCost => ({
  kind: "annual_reserve",
  id: Id.of<"RecurringCost">(id).unwrap(),
  name: NonEmptyText.of(`年払い${id}`).unwrap(),
  costGroup: "subscription",
  chargeDay: DayOfMonth.of(chargeDay).unwrap(),
  annualAmount: Yen.input.positive(12_000).unwrap(),
  renewalMonth: Month.of(renewalMonth).unwrap(),
});

const fixedOn = (id: number, chargeDay: number): RecurringCost => ({
  kind: "fixed",
  id: Id.of<"RecurringCost">(id).unwrap(),
  name: NonEmptyText.of(`定額${id}`).unwrap(),
  costGroup: "living",
  chargeDay: DayOfMonth.of(chargeDay).unwrap(),
  amount: Yen.bounded(5_000).unwrap(),
});

const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const ids = (lines: readonly CostLine[], today: PlainDate): readonly number[] =>
  annualChargesToday(lines, today).map((item) => item.recurringCostId);

describe("annualChargesToday（年払いの引き落とし日当日。Issue #122）", () => {
  const lines: readonly CostLine[] = [
    ...initialCostLines([annual(1, 25, 11), annual(2, 31, 11), annual(3, 25, 12), fixedOn(4, 25)]),
    {
      state: "confirmed",
      source: "adhoc",
      name: NonEmptyText.of("臨時").unwrap(),
      amount: Yen.bounded(1).unwrap(),
      edited: true,
    },
  ];

  it("更新月の引き落とし日の当日だけ、その年払いの行を返す（前日・翌日・別の月は返さない）", () => {
    expect(ids(lines, date(2026, 11, 25))).toEqual([1]);
    expect(annualChargesToday(lines, date(2026, 11, 25))).toEqual([
      { recurringCostId: 1, name: "年払い1" },
    ]);
    expect(ids(lines, date(2026, 11, 24))).toEqual([]);
    expect(ids(lines, date(2026, 11, 26))).toEqual([]);
    expect(ids(lines, date(2026, 12, 25))).toEqual([3]);
    expect(ids(lines, date(2026, 10, 25))).toEqual([]);
  });

  it("その月にない引き落とし日（31 日）は月末日とする", () => {
    expect(ids(lines, date(2026, 11, 30))).toEqual([2]);
    expect(ids(lines, date(2026, 12, 1))).toEqual([]);
  });

  it("年払いでない行（毎月定額・臨時固定費）は返さない", () => {
    expect(ids([...initialCostLines([fixedOn(4, 25)])], date(2026, 11, 25))).toEqual([]);
  });
});
