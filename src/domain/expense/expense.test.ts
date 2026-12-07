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

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const day = PlainDate.of(2026, 12, 7).unwrap();

const cycle: OpenCycle = {
  status: "open",
  id: Id.of<"Cycle">(3).unwrap(),
  startedAt: Instant.of(0).unwrap(),
  debitOpeningBalance: yen(50_000),
  variableBudget: yen(50_000),
  debitChangeCount: 0,
};

const food: Category = {
  id: Id.of<"Category">(5).unwrap(),
  name: NonEmptyText.of("食費").unwrap(),
  defaultPaymentKind: "debit",
  cycleLimit: null,
  countsTowardDailyCap: true,
  archivedAt: null,
};

const entry = (overrides: Partial<ExpenseEntry> = {}): ExpenseEntry => ({
  amount: Yen.input.positive(1_200).unwrap(),
  category: food,
  paymentKind: null,
  occurredOn: day,
  memo: null,
  source: "web",
  ...overrides,
});

const noTotals: ExpenseTotals = { cycle: yen(0), week: yen(0) };

describe("newExpense（要件 §5.2）", () => {
  it("支払方法を省略したら、カテゴリの既定にする", () => {
    expect(newExpense(cycle, entry(), noTotals)).toEqual(
      Result.ok({
        cycleId: 3,
        occurredOn: day,
        amount: 1_200,
        categoryId: 5,
        paymentKind: "debit",
        memo: null,
        source: "web",
      }),
    );
  });

  it("支払方法を指定したら、カテゴリの既定より優先する。メモと経路はそのまま持つ", () => {
    const memo = NonEmptyText.of("ランチ").unwrap();
    const r = newExpense(
      cycle,
      entry({ paymentKind: "external", memo, source: "shortcut" }),
      noTotals,
    );
    expect(r).toEqual(
      Result.ok({
        cycleId: 3,
        occurredOn: day,
        amount: 1_200,
        categoryId: 5,
        paymentKind: "external",
        memo: "ランチ",
        source: "shortcut",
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

  it("性質：受け付けるのは、どちらの合計も上限以下になるときだけ", () => {
    const total = fc.integer({ min: 0, max: limit });
    const amount = fc.integer({ min: 1, max: Yen.inputLimit });
    fc.assert(
      fc.property(total, total, amount, (c, w, a) => {
        const r = newExpense(cycle, entry({ amount: Yen.input.positive(a).unwrap() }), {
          cycle: yen(c),
          week: yen(w),
        });
        expect(r.isOk()).toBe(c + a <= limit && w + a <= limit);
      }),
    );
  });
});
