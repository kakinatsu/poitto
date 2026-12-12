import { describe, expect, it } from "vitest";
import {
  EditExpenseRequest,
  Expense,
  ExpenseParams,
  ExpenseSource,
  ListExpensesResponse,
  RecordExpenseRequest,
} from "./expense";
import { PaymentKind } from "./payment-kind";

// 1 つのキーを除いたオブジェクト（必須の項目を確かめるため）
const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

describe("列挙値", () => {
  it("支払方法は debit と external", () => {
    expect(PaymentKind.options).toEqual(["debit", "external"]);
  });
  it("登録経路は web と shortcut", () => {
    expect(ExpenseSource.options).toEqual(["web", "shortcut"]);
  });
});

describe("RecordExpenseRequest（POST /api/expenses、要件 §5.2）", () => {
  it("金額とカテゴリだけで受け付ける", () => {
    expect(RecordExpenseRequest.parse({ amount: 500, categoryId: 1 })).toEqual({
      amount: 500,
      categoryId: 1,
    });
  });
  it("支払方法・発生日・メモを受け付ける。メモは前後の空白を除く", () => {
    expect(
      RecordExpenseRequest.parse({
        amount: 500,
        categoryId: 1,
        paymentKind: "external",
        occurredOn: "2026-12-06",
        memo: " 昼ごはん ",
      }),
    ).toEqual({
      amount: 500,
      categoryId: 1,
      paymentKind: "external",
      occurredOn: "2026-12-06",
      memo: "昼ごはん",
    });
  });
  it("空のメモは null にそろえる", () => {
    expect(RecordExpenseRequest.parse({ amount: 1, categoryId: 1, memo: "" }).memo).toBeNull();
  });
  it.each([0, -1, 1.5, "500", 100_000_001])("金額 %j を拒む（金額 0・小数・文字列）", (amount) => {
    expect(RecordExpenseRequest.safeParse({ amount, categoryId: 1 }).success).toBe(false);
  });
  it("金額の上限 1億円を受け付ける", () => {
    expect(RecordExpenseRequest.safeParse({ amount: 100_000_000, categoryId: 1 }).success).toBe(
      true,
    );
  });
  it.each([
    ["categoryId", 0],
    ["categoryId", undefined],
    ["paymentKind", "cash"],
    ["occurredOn", "2026-02-30"],
    ["occurredOn", null],
    ["memo", 1],
  ])("%s が %j なら拒む", (key, value) => {
    expect(RecordExpenseRequest.safeParse({ amount: 1, categoryId: 1, [key]: value }).success).toBe(
      false,
    );
  });
  it("知らないキー（綴り間違いを含む）を拒む", () => {
    expect(RecordExpenseRequest.safeParse({ ammount: 1, categoryId: 1 }).success).toBe(false);
    expect(
      RecordExpenseRequest.safeParse({ amount: 1, categoryId: 1, source: "web" }).success,
    ).toBe(false);
  });
});

describe("EditExpenseRequest（PATCH /api/expenses/:id）", () => {
  it("1 項目だけでも受け付ける", () => {
    expect(EditExpenseRequest.parse({ amount: 600 })).toEqual({ amount: 600 });
    expect(EditExpenseRequest.parse({ categoryId: 2 })).toEqual({ categoryId: 2 });
    expect(EditExpenseRequest.parse({ paymentKind: "debit" })).toEqual({ paymentKind: "debit" });
    expect(EditExpenseRequest.parse({ occurredOn: "2026-12-01" })).toEqual({
      occurredOn: "2026-12-01",
    });
  });
  it("メモは null か空文字で消せる", () => {
    expect(EditExpenseRequest.parse({ memo: null })).toEqual({ memo: null });
    expect(EditExpenseRequest.parse({ memo: "  " })).toEqual({ memo: null });
  });
  it("項目が 1 つも無い要求を拒む", () => {
    expect(EditExpenseRequest.safeParse({}).success).toBe(false);
  });
  it("値の範囲は登録と同じ", () => {
    expect(EditExpenseRequest.safeParse({ amount: 0 }).success).toBe(false);
    expect(EditExpenseRequest.safeParse({ categoryId: 0 }).success).toBe(false);
    expect(EditExpenseRequest.safeParse({ paymentKind: "" }).success).toBe(false);
    expect(EditExpenseRequest.safeParse({ occurredOn: "1899-12-31" }).success).toBe(false);
    expect(EditExpenseRequest.safeParse({ source: "web" }).success).toBe(false);
  });
});

describe("ExpenseParams", () => {
  it("パスの id を数値にする", () => {
    expect(ExpenseParams.parse({ id: "12" })).toEqual({ id: 12 });
    expect(ExpenseParams.safeParse({ id: "0" }).success).toBe(false);
  });
});

describe("応答の支出", () => {
  const expense = {
    id: 1,
    occurredOn: "2026-12-06",
    amount: 500,
    categoryId: 1,
    paymentKind: "debit",
    memo: null,
    createdAt: "2026-12-10T09:00:00.000Z",
    source: "shortcut",
  };
  it("一覧と 1 件の形", () => {
    expect(Expense.parse(expense)).toEqual(expense);
    expect(ListExpensesResponse.parse({ expenses: [expense] })).toEqual({ expenses: [expense] });
  });
  it.each(Object.keys(expense))("%s は必須", (key) => {
    const rest = omit(expense, key);
    expect(Expense.safeParse(rest).success).toBe(false);
  });
  it("登録経路は web か shortcut", () => {
    expect(Expense.safeParse({ ...expense, source: "web" }).success).toBe(true);
    expect(Expense.safeParse({ ...expense, source: "api" }).success).toBe(false);
  });
});
