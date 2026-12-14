import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PlainDate } from "../calendar/plain-date";
import { weekdaysBetween } from "../calendar/weekday";
import { type BudgetBoxId, Id } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { type BudgetBox, type CycleBudgetBox, cycleBudgetBox, variableBudget } from "./budget-box";

const L = Yen.totalLimit;
const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const id = (n: number): BudgetBoxId => Id.of<"BudgetBox">(n).unwrap();
const lunch = (daily: number): BudgetBox => ({
  kind: "weekday",
  id: id(1),
  name: NonEmptyText.of("昼ごはん").unwrap(),
  dailyAmount: yen(daily),
});
const others = (amount: number): BudgetBox => ({
  kind: "period",
  id: id(2),
  name: NonEmptyText.of("それ以外").unwrap(),
  cycleAmount: yen(amount),
});

describe("cycleBudgetBox（要件 §6 予算の枠のサイクルの額）", () => {
  it("例：平日型は 1日の目安額 × 開始日〜目安日の前日の平日数（600 円 × 21 日 = 12,600 円）", () => {
    // 2026-12-28〜2027-01-27 の平日は 21 日（元日と成人の日を除く）
    expect(cycleBudgetBox(lunch(600), date(2026, 12, 28), date(2027, 1, 28))).toEqual(
      Result.ok({ kind: "weekday", budgetBoxId: id(1), dailyAmount: 600, cycleAmount: 12_600 }),
    );
  });

  it("例：期間型はマスタの額のまま", () => {
    expect(cycleBudgetBox(others(38_000), date(2026, 12, 28), date(2027, 1, 28))).toEqual(
      Result.ok({ kind: "period", budgetBoxId: id(2), cycleAmount: 38_000 }),
    );
  });

  it("平日型の cycleAmount は dailyAmount × 平日数。期間型は日付によらない", () => {
    const base = date(2026, 1, 1);
    fc.assert(
      fc.property(
        fc.nat(800),
        fc.nat(60),
        fc.integer({ min: 0, max: Yen.inputLimit }),
        (s, n, daily) => {
          const start = PlainDate.addDays(base, s).unwrap();
          const target = PlainDate.addDays(start, n).unwrap();
          const weekdays = weekdaysBetween({
            from: start,
            to: PlainDate.addDays(target, -1).unwrap(),
          });
          const weekday = cycleBudgetBox(lunch(daily), start, target).unwrap();
          expect(weekday).toEqual({
            kind: "weekday",
            budgetBoxId: id(1),
            dailyAmount: daily,
            cycleAmount: daily * weekdays,
          });
          expect(cycleBudgetBox(others(daily), start, target).unwrap()).toEqual({
            kind: "period",
            budgetBoxId: id(2),
            cycleAmount: daily,
          });
        },
      ),
    );
  });

  it("平日型の額が上限（1兆円）を超えたら失敗する", () => {
    // 2026-12-14（月）〜12-15（火）の 2 日
    expect(cycleBudgetBox(lunch(L / 2), date(2026, 12, 14), date(2026, 12, 16))).toEqual(
      Result.ok({ kind: "weekday", budgetBoxId: id(1), dailyAmount: L / 2, cycleAmount: L }),
    );
    expect(cycleBudgetBox(lunch(L), date(2026, 12, 14), date(2026, 12, 16))).toEqual(
      Result.err({ type: "AboveTotalLimit" }),
    );
  });
});

describe("variableBudget（変動費の枠：枠のサイクルの額の合計）", () => {
  const box = (amount: number): CycleBudgetBox => ({
    kind: "period",
    budgetBoxId: id(2),
    cycleAmount: yen(amount),
  });
  it("合計を返し、上限を超えたら失敗する", () => {
    expect(variableBudget([box(12_000), box(38_000)])).toEqual(Result.ok(50_000));
    expect(variableBudget([])).toEqual(Result.ok(0));
    expect(variableBudget([box(L), box(1)])).toEqual(Result.err({ type: "AboveTotalLimit" }));
  });
});
