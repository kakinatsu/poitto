import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { PlainDate } from "../calendar/plain-date";
import type { Category } from "../category/category";
import type { OpenCycle } from "../cycle/cycle";
import { Id } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { type ExpenseEntry, type ExpenseTotals, newExpense } from "./expense";
import { spentAmount } from "./spent-amount";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const day = PlainDate.of(2026, 12, 7).unwrap();

const cycle: OpenCycle = {
  status: "open",
  id: Id.of<"Cycle">(3).unwrap(),
  startedAt: Instant.of(0).unwrap(),
  openingNetBalance: Yen.signedBounded(0).unwrap(),
  boxes: [],
  expenseChangeCount: 0,
};

const food: Category = {
  id: Id.of<"Category">(5).unwrap(),
  name: NonEmptyText.of("食費").unwrap(),
  budgetBoxId: Id.of<"BudgetBox">(2).unwrap(),
  archivedAt: null,
};

const entry = (overrides: Partial<ExpenseEntry> = {}): ExpenseEntry => ({
  spent: spentAmount(Yen.input.nonNegative(1_200).unwrap(), Yen.zero).unwrap(),
  category: food,
  occurredOn: day,
  memo: null,
  fromSavings: false,
  source: "web",
  ...overrides,
});

const noTotals: ExpenseTotals = { cycle: yen(0), week: yen(0) };

describe("newExpense（要件 §5.2）", () => {
  it("支出額と使ったポイント・メモ・貯金から出す印・経路をそのまま持つ", () => {
    const memo = NonEmptyText.of("ランチ").unwrap();
    const spent = spentAmount(
      Yen.input.nonNegative(1_000).unwrap(),
      Yen.input.nonNegative(200).unwrap(),
    ).unwrap();
    expect(
      newExpense(cycle, entry({ spent, memo, fromSavings: true, source: "shortcut" }), noTotals),
    ).toEqual(
      Result.ok({
        cycleId: 3,
        occurredOn: day,
        spent: { amount: 1_000, pointsUsed: 200 },
        categoryId: 5,
        memo: "ランチ",
        fromSavings: true,
        source: "shortcut",
      }),
    );
  });

  it("全額ポイント払い（支出額 0）は、サイクルと週の合計が上限ちょうどでも記録できる", () => {
    const spent = spentAmount(Yen.zero, Yen.input.nonNegative(500).unwrap()).unwrap();
    const atLimit = { cycle: yen(Yen.totalLimit), week: yen(Yen.totalLimit) };
    expect(newExpense(cycle, entry({ spent }), atLimit)).toEqual(
      Result.ok({
        cycleId: 3,
        occurredOn: day,
        spent: { amount: 0, pointsUsed: 500 },
        categoryId: 5,
        memo: null,
        fromSavings: false,
        source: "web",
      }),
    );
  });

  it("アーカイブ済みのカテゴリは拒む", () => {
    const archived = { ...food, archivedAt: Instant.of(1).unwrap() };
    expect(newExpense(cycle, entry({ category: archived }), noTotals)).toEqual(
      Result.err({ type: "CategoryArchived" }),
    );
  });
});

describe("newExpense の合計の上限（要件 §6 合計の上限）", () => {
  const limit = Yen.totalLimit;

  it("サイクルの合計がちょうど 1兆円になる入力は受け付け、1 円でも超えれば拒む", () => {
    const totals = { cycle: yen(limit - 1_200), week: yen(0) };
    expect(newExpense(cycle, entry(), totals).isOk()).toBe(true);
    expect(newExpense(cycle, entry(), { ...totals, cycle: yen(limit - 1_199) })).toEqual(
      Result.err({ type: "AboveTotalLimit", scope: "cycle_expenses" }),
    );
  });

  it("暦週の合計も同じように拒む（サイクルの合計とは別に数える）", () => {
    const totals = { cycle: yen(0), week: yen(limit - 1_200) };
    expect(newExpense(cycle, entry(), totals).isOk()).toBe(true);
    expect(newExpense(cycle, entry(), { ...totals, week: yen(limit - 1_199) })).toEqual(
      Result.err({ type: "AboveTotalLimit", scope: "week_expenses" }),
    );
  });

  it("両方を超えるときは、サイクルの合計を先に示す", () => {
    const over = { cycle: yen(limit), week: yen(limit) };
    expect(newExpense(cycle, entry(), over)).toEqual(
      Result.err({ type: "AboveTotalLimit", scope: "cycle_expenses" }),
    );
  });

  it("性質：受け付けるのは、支出額を足してもどちらの合計も上限以下になるときだけ（ポイントは合計に入れない）", () => {
    const total = fc.integer({ min: 0, max: limit });
    const amount = fc.integer({ min: 0, max: Yen.inputLimit });
    const points = fc.integer({ min: 0, max: Yen.inputLimit });
    fc.assert(
      fc.property(total, total, amount, points, (c, w, a, p) => {
        fc.pre(a > 0 || p > 0);
        const spent = spentAmount(
          Yen.input.nonNegative(a).unwrap(),
          Yen.input.nonNegative(p).unwrap(),
        ).unwrap();
        const r = newExpense(cycle, entry({ spent }), {
          cycle: yen(c),
          week: yen(w),
        });
        expect(r.isOk()).toBe(c + a <= limit && w + a <= limit);
      }),
    );
  });
});
