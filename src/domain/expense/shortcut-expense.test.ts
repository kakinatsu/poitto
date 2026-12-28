import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { PlainDate } from "../calendar/plain-date";
import type { Category } from "../category/category";
import type { OpenCycle } from "../cycle/cycle";
import { Id } from "../ids";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { resolveShortcutExpense, type ShortcutExpenseInput } from "./shortcut-expense";

const text = (value: string) => NonEmptyText.of(value).unwrap();
const zero = Yen.zero;
const today = PlainDate.of(2026, 12, 8).unwrap();
const boxId = Id.of<"BudgetBox">(2).unwrap();
const cycle: OpenCycle = {
  status: "open",
  id: Id.of<"Cycle">(7).unwrap(),
  startedAt: Instant.of(0).unwrap(),
  openingNetBalance: Yen.signedBounded(0).unwrap(),
  boxes: [],
  expenseChangeCount: 0,
};
const food: Category = {
  id: Id.of<"Category">(1).unwrap(),
  name: text("Cafe"),
  budgetBoxId: boxId,
  archivedAt: null,
};
const travel: Category = {
  ...food,
  id: Id.of<"Category">(2).unwrap(),
  name: text("交通費"),
};
const archived: Category = {
  ...food,
  id: Id.of<"Category">(3).unwrap(),
  name: text("旧"),
  archivedAt: Instant.of(0).unwrap(),
};
const categories = [food, travel, archived];
const input: ShortcutExpenseInput = {
  amount: Yen.input.positive(300).unwrap(),
  category: null,
  memo: null,
};
const resolve = (overrides: Partial<ShortcutExpenseInput>, shortcutDefaultCategoryId = travel.id) =>
  resolveShortcutExpense(
    { ...input, ...overrides },
    { shortcutDefaultCategoryId },
    categories,
    cycle,
    today,
    { cycle: zero, week: zero },
  );

describe("resolveShortcutExpense", () => {
  it("既定カテゴリを ID で選び、ポイント 0 と JST の登録日で保存する", () => {
    expect(resolve({})).toEqual(
      Result.ok({
        categoryName: "交通費",
        expense: {
          cycleId: 7,
          categoryId: 2,
          occurredOn: today,
          spent: { amount: 300, pointsUsed: 0 },
          memo: null,
          fromSavings: false,
          source: "shortcut",
        },
      }),
    );
  });

  it("指定したカテゴリを完全一致で探す", () => {
    const r = resolveShortcutExpense(
      { ...input, category: text(" Cafe "), memo: text("昼") },
      { shortcutDefaultCategoryId: null },
      categories,
      cycle,
      today,
      { cycle: zero, week: zero },
    );
    expect(r).toEqual(
      Result.ok({
        categoryName: "Cafe",
        expense: {
          cycleId: 7,
          categoryId: 1,
          occurredOn: today,
          spent: { amount: 300, pointsUsed: 0 },
          memo: "昼",
          fromSavings: false,
          source: "shortcut",
        },
      }),
    );
    for (const name of ["Ca", "cafe", "Ｃａｆｅ"]) {
      expect(resolve({ category: text(name) })).toEqual(Result.err({ type: "CategoryNotFound" }));
    }
  });

  it("未設定・不明・アーカイブ済みを区別する", () => {
    expect(
      resolveShortcutExpense(input, { shortcutDefaultCategoryId: null }, categories, cycle, today, {
        cycle: zero,
        week: zero,
      }),
    ).toEqual(Result.err({ type: "DefaultCategoryNotSet" }));
    expect(resolve({}, Id.of<"Category">(9).unwrap())).toEqual(
      Result.err({ type: "CategoryNotFound" }),
    );
    expect(resolve({}, archived.id)).toEqual(Result.err({ type: "CategoryArchived" }));
    expect(resolve({ category: archived.name })).toEqual(Result.err({ type: "CategoryArchived" }));
  });
});
