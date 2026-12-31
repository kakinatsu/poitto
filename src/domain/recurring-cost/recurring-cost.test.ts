import type { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { IntervalMonths, Month, Year } from "../calendar/month";
import { DayOfMonth } from "../calendar/payday";
import { Id } from "../ids";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import {
  planRecurringCostUpdate,
  type RecurringCostDetails,
  type RecurringCostEntry,
  type RecurringCostInput,
  reserveInstallment,
} from "./recurring-cost";
import { ReserveSchedule } from "./reserve-schedule";

const errorOf = <T, E>(result: Result<T, E>): E => {
  if (result.isOk()) {
    throw new Error("Expected an error");
  }
  return result.error;
};

const id = (n: number) => Id.of<"RecurringCost">(n).unwrap();
const now = Instant.of(Date.UTC(2026, 11, 8)).unwrap();
const before = Instant.of(Date.UTC(2026, 11, 7)).unwrap();
const amount = (n: number) => Yen.input.nonNegative(n).unwrap();
const positive = (n: number) => Yen.input.positive(n).unwrap();
const interval = (n: number) => IntervalMonths.of(n).unwrap();
const month = (m: number) => Month.of(m).unwrap();
const year = (y: number) => Year.of(y).unwrap();
const schedule = (n: number, m: number, y: number | null = null) =>
  ReserveSchedule.of({
    intervalMonths: interval(n),
    renewalMonth: month(m),
    renewalYear: y === null ? null : year(y),
  }).unwrap();
const chargeDay = DayOfMonth.of(27).unwrap();
const common = {
  name: NonEmptyText.of("定期支出").unwrap(),
  costGroup: "living",
  chargeDay,
} as const;
const fixed = (n: number): RecurringCostDetails => ({
  ...common,
  kind: "fixed",
  amount: amount(n),
});
const input = (details: RecurringCostDetails): RecurringCostInput => ({
  id: null,
  details,
  archived: false,
});

describe("定期支出マスタ", () => {
  it.each([
    [1, 12, 1],
    [12, 12, 1],
    [13, 12, 2],
    [100_000_000, 12, 8_333_334],
    [8_401, 2, 4_201],
    [10_000, 3, 3_334],
    [10_000, 5, 2_000],
    [24_000, 24, 1_000],
    [12_000, 12, 1_000],
  ])(
    "1 回 %i 円・%i か月ごとの月割り積立額は %i 円（Issue #196 例 3）",
    (charge, n, installment) => {
      expect(reserveInstallment(positive(charge), interval(n))).toBe(installment);
    },
  );

  it("性質：1 回の額 ≦ 月割り積立額 × N < 1 回の額 ＋ N", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000_000 }),
        fc.integer({ min: 2, max: 60 }),
        (charge, n) => {
          const m = reserveInstallment(positive(charge), interval(n));
          expect(charge).toBeLessThanOrEqual(m * n);
          expect(m * n).toBeLessThan(charge + n);
        },
      ),
    );
  });

  it("存在しない ID、ID の重複、使用中の項目の送り忘れはそれぞれ拒む", () => {
    const details = fixed(100);
    const current: readonly RecurringCostEntry[] = [
      { ...details, id: id(1), archivedAt: null },
      { ...details, id: id(2), archivedAt: before },
    ];
    const first = { ...input(details), id: id(1) };
    expect(errorOf(planRecurringCostUpdate(current, [{ ...first, id: id(3) }], now))).toEqual({
      type: "RecurringCostNotFound",
      id: 3,
    });
    expect(errorOf(planRecurringCostUpdate(current, [first, first], now))).toEqual({
      type: "RecurringCostIdDuplicated",
      id: 1,
    });
    expect(errorOf(planRecurringCostUpdate(current, [], now))).toEqual({
      type: "ActiveRecurringCostMissing",
      id: 1,
    });
    expect(planRecurringCostUpdate(current, [first], now).unwrap()).toEqual([
      { operation: "update", id: 1, details, sortOrder: 0, archivedAt: null },
    ]);
  });

  it("新しい行と既存行の編集・再アーカイブ・復元を入力順に計画する", () => {
    const details = fixed(100);
    const current: readonly RecurringCostEntry[] = [
      { ...details, id: id(1), archivedAt: null },
      { ...details, id: id(2), archivedAt: before },
      { ...details, id: id(3), archivedAt: before },
    ];
    const data = input(details);
    expect(
      planRecurringCostUpdate(
        current,
        [
          data,
          { ...data, id: id(3) },
          { ...data, id: id(2), archived: true },
          { ...data, id: id(1), archived: true },
          { ...data, archived: true },
        ],
        now,
      ).unwrap(),
    ).toEqual([
      { operation: "insert", details, sortOrder: 0, archivedAt: null },
      { operation: "update", id: 3, details, sortOrder: 1, archivedAt: null },
      { operation: "update", id: 2, details, sortOrder: 2, archivedAt: before },
      { operation: "update", id: 1, details, sortOrder: 3, archivedAt: now },
      { operation: "insert", details, sortOrder: 4, archivedAt: now },
    ]);
  });

  it("1 兆円ちょうどまで。目安額とアーカイブを除き、まとめ払い積立は N で割った切り上げの月額を使う", () => {
    // HTTP の 100 件 × 1 億円では上限に届かないため、ドメイン境界で直接組み立てる。
    const nearLimit = Array.from({ length: 9_999 }, () => input(fixed(100_000_000)));
    const reserve = input({
      ...common,
      kind: "annual_reserve",
      chargeAmount: positive(3),
      schedule: schedule(2, 1),
    });
    // N=2 なので ceil(3 / 2) = 2 円（N=12 なら 1 円なので、N で割っていることもここで確かめる）
    const base = [
      ...nearLimit,
      input(fixed(99_999_998)),
      reserve,
      input({ ...common, kind: "variable", referenceAmount: amount(100) }),
      input({ ...common, kind: "occasional", referenceAmount: amount(100) }),
      { ...input(fixed(100)), archived: true },
    ];
    expect(planRecurringCostUpdate([], base, now).isOk()).toBe(true);
    expect(errorOf(planRecurringCostUpdate([], [...base, input(fixed(1))], now))).toEqual({
      type: "AboveTotalLimit",
      scope: "master",
    });
  });
});
