// 定期支出の引き落とし日当日の判定（Issue #122）。DB を使わない純粋な関数だが、usecase のテストの置き場にそろえる
import { describe, expect, it } from "vitest";
import { IntervalMonths, Month, Year } from "../../../src/domain/calendar/month";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { PlainDate } from "../../../src/domain/calendar/plain-date";
import { Id } from "../../../src/domain/ids";
import { Yen } from "../../../src/domain/money/yen";
import { NonEmptyText } from "../../../src/domain/non-empty-text";
import { type CostLine, initialCostLines } from "../../../src/domain/recurring-cost/cost-line";
import type { RecurringCost } from "../../../src/domain/recurring-cost/recurring-cost";
import { ReserveSchedule } from "../../../src/domain/recurring-cost/reserve-schedule";
import { chargesToday } from "../../../src/usecase/settlement/settlement-draft";

const reserve = (
  id: number,
  chargeDay: number,
  renewalMonth: number,
  intervalMonths = 12,
  renewalYear: number | null = null,
): RecurringCost => ({
  kind: "annual_reserve",
  id: Id.of<"RecurringCost">(id).unwrap(),
  name: NonEmptyText.of(`まとめ払い${id}`).unwrap(),
  costGroup: "subscription",
  chargeDay: DayOfMonth.of(chargeDay).unwrap(),
  chargeAmount: Yen.input.positive(12_000).unwrap(),
  schedule: ReserveSchedule.of({
    intervalMonths: IntervalMonths.of(intervalMonths).unwrap(),
    renewalMonth: Month.of(renewalMonth).unwrap(),
    renewalYear: renewalYear === null ? null : Year.of(renewalYear).unwrap(),
  }).unwrap(),
});

const fixedOn = (id: number, chargeDay: number): RecurringCost => ({
  kind: "fixed",
  id: Id.of<"RecurringCost">(id).unwrap(),
  name: NonEmptyText.of(`定額${id}`).unwrap(),
  costGroup: "living",
  chargeDay: DayOfMonth.of(chargeDay).unwrap(),
  amount: Yen.bounded(5_000).unwrap(),
});

const monthly = (
  id: number,
  kind: "variable" | "occasional",
  chargeDay: number,
): RecurringCost => ({
  kind,
  id: Id.of<"RecurringCost">(id).unwrap(),
  name: NonEmptyText.of(`${kind}${id}`).unwrap(),
  costGroup: "living",
  chargeDay: DayOfMonth.of(chargeDay).unwrap(),
  referenceAmount: null,
});

const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
// 前回の精算日は、ふだんは今日より前（ここでは 2000-01-01）
const longAgo = PlainDate.of(2000, 1, 1).unwrap();
const ids = (
  lines: readonly CostLine[],
  today: PlainDate,
  lastSettledOn = longAgo,
): readonly number[] =>
  chargesToday(lines, lastSettledOn, today, []).map((item) => item.recurringCostId);

describe("chargesToday（定期支出の引き落とし日当日。Issue #122・#196）", () => {
  const lines: readonly CostLine[] = [
    ...initialCostLines([
      reserve(1, 25, 11),
      reserve(2, 31, 11),
      reserve(3, 25, 12),
      fixedOn(4, 25),
    ]),
    {
      state: "confirmed",
      source: "adhoc",
      name: NonEmptyText.of("臨時").unwrap(),
      amount: Yen.bounded(1).unwrap(),
      edited: true,
    },
  ];

  it("年払いは更新月の、毎月定額は毎月の、引き落とし日の当日だけ返す（前日・翌日は返さない）", () => {
    expect(ids(lines, date(2026, 11, 25))).toEqual([1, 4]);
    expect(chargesToday(lines, longAgo, date(2026, 11, 25), [])).toEqual([
      { recurringCostId: 1, name: "まとめ払い1" },
      { recurringCostId: 4, name: "定額4" },
    ]);
    expect(ids(lines, date(2026, 11, 24))).toEqual([]);
    expect(ids(lines, date(2026, 11, 26))).toEqual([]);
    expect(ids(lines, date(2026, 12, 25))).toEqual([3, 4]);
    expect(ids(lines, date(2026, 10, 25))).toEqual([4]);
  });

  it("N か月ごとのまとめ払い積立は、引き落とし月の引き落とし日当日だけ返す", () => {
    const multi = initialCostLines([reserve(10, 20, 1, 2), reserve(11, 20, 3, 24, 2027)]);
    expect(ids(multi, date(2027, 1, 20))).toEqual([10]);
    expect(ids(multi, date(2027, 2, 20))).toEqual([]);
    expect(ids(multi, date(2027, 3, 20))).toEqual([10, 11]);
    expect(ids(multi, date(2028, 3, 20))).toEqual([10]);
    expect(ids(multi, date(2029, 3, 20))).toEqual([10, 11]);
  });

  it("その月にない引き落とし日（31 日）は月末日とする", () => {
    expect(ids(lines, date(2026, 11, 30))).toEqual([2]);
    expect(ids(lines, date(2026, 12, 1))).toEqual([]);
  });

  it("毎月の項目は、毎月その引き落とし日の当日に返す（臨時固定費は返さない）", () => {
    const fixedOnly = initialCostLines([fixedOn(4, 25)]);
    expect(ids(fixedOnly, date(2026, 11, 25))).toEqual([4]);
    expect(ids(fixedOnly, date(2026, 10, 25))).toEqual([4]);
    expect(ids(fixedOnly, date(2026, 11, 24))).toEqual([]);
  });

  it("毎月の項目は、今回の金額が 0 円の行と未確定の行を返さない（引き落としがない・額が決まっていない）", () => {
    const amountOf = (id: number, amount: number): CostLine => ({
      state: "confirmed",
      source: {
        id: Id.of<"RecurringCost">(id).unwrap(),
        kind: "occasional",
        costGroup: "living",
        chargeDay: DayOfMonth.of(10).unwrap(),
      },
      name: NonEmptyText.of(`不定期${id}`).unwrap(),
      amount: Yen.bounded(amount).unwrap(),
      edited: true,
    });
    const today = date(2026, 11, 10);
    expect(ids([amountOf(5, 0), amountOf(6, 1)], today)).toEqual([6]);
    // 未編集の毎月変動は未確定、不定期は 0 円で始まる
    expect(
      ids(initialCostLines([monthly(7, "variable", 10), monthly(8, "occasional", 10)]), today),
    ).toEqual([]);
  });

  it("「まだ反映されていない」と選ばれた行は、確かめてあるので返さない", () => {
    const selected = [Id.of<"RecurringCost">(4).unwrap()];
    expect(
      chargesToday(lines, longAgo, date(2026, 11, 25), selected).map((c) => c.recurringCostId),
    ).toEqual([1]);
  });

  it("前回の精算日（初回はセットアップの日）が今日なら、今日の分は計算に入らないので返さない", () => {
    const today = date(2026, 11, 25);
    expect(ids(lines, today, today)).toEqual([]);
    expect(ids(lines, today, date(2026, 11, 24))).toEqual([1, 4]);
  });
});
