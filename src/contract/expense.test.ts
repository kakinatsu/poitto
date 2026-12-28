import { describe, expect, it } from "vitest";
import {
  EditExpenseRequest,
  EditExpenseResponse,
  Expense,
  ExpenseParams,
  ExpenseSource,
  ListExpensesResponse,
  RecordExpenseRequest,
  RecordExpenseResponse,
} from "./expense";

const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

const sampleExpense = {
  id: 1,
  createdAt: "2026-12-06T03:00:00Z",
  occurredOn: "2026-12-06",
  amount: 500,
  pointsUsed: 100,
  categoryId: 2,
  memo: null,
  fromSavings: false,
  source: "web",
};

const sampleBox = {
  kind: "weekday",
  budgetBoxId: 1,
  name: "昼ごはん",
  dailyAmount: 600,
  cycleAmount: 12_600,
  today: { kind: "weekday", remaining: 100 },
  carriedOver: 0,
  overflowToday: null,
};

describe("ExpenseSource", () => {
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
  it("全額ポイント（amount 0 かつ pointsUsed >= 1）を受け付ける", () => {
    expect(RecordExpenseRequest.parse({ amount: 0, pointsUsed: 500, categoryId: 1 })).toEqual({
      amount: 0,
      pointsUsed: 500,
      categoryId: 1,
    });
  });
  it("発生日・メモ・ポイント・貯金から出す印を受け付ける。メモは前後の空白を除く", () => {
    expect(
      RecordExpenseRequest.parse({
        amount: 500,
        pointsUsed: 200,
        categoryId: 1,
        occurredOn: "2026-12-06",
        memo: " 昼ごはん ",
        fromSavings: true,
      }),
    ).toEqual({
      amount: 500,
      pointsUsed: 200,
      categoryId: 1,
      occurredOn: "2026-12-06",
      memo: "昼ごはん",
      fromSavings: true,
    });
  });
  it("空のメモは null にそろえる", () => {
    expect(RecordExpenseRequest.parse({ amount: 1, categoryId: 1, memo: "" }).memo).toBeNull();
  });
  it("支出額とポイントの合計が 0 の要求を拒む", () => {
    expect(RecordExpenseRequest.safeParse({ amount: 0, categoryId: 1 }).success).toBe(false);
    expect(
      RecordExpenseRequest.safeParse({ amount: 0, pointsUsed: 0, categoryId: 1 }).success,
    ).toBe(false);
  });
  it.each([-1, 1.5, "500", 100_000_001])("金額 %j を拒む", (amount) => {
    expect(RecordExpenseRequest.safeParse({ amount, categoryId: 1 }).success).toBe(false);
    expect(
      RecordExpenseRequest.safeParse({ amount: 1, pointsUsed: amount, categoryId: 1 }).success,
    ).toBe(false);
  });
  it("金額とポイントの上限 1億円をそれぞれ受け付ける", () => {
    expect(
      RecordExpenseRequest.safeParse({
        amount: 100_000_000,
        pointsUsed: 100_000_000,
        categoryId: 1,
      }).success,
    ).toBe(true);
  });
  it.each([
    ["categoryId", 0],
    ["categoryId", undefined],
    ["occurredOn", "2026-02-30"],
    ["occurredOn", null],
    ["memo", 1],
    ["pointsUsed", null],
    ["fromSavings", 1],
    ["fromSavings", null],
  ])("%s が %j なら拒む", (key, value) => {
    expect(RecordExpenseRequest.safeParse({ amount: 1, categoryId: 1, [key]: value }).success).toBe(
      false,
    );
  });
  it("paymentKind や知らないキーを拒む", () => {
    expect(
      RecordExpenseRequest.safeParse({ amount: 1, categoryId: 1, paymentKind: "debit" }).success,
    ).toBe(false);
    expect(RecordExpenseRequest.safeParse({ ammount: 1, categoryId: 1 }).success).toBe(false);
    expect(
      RecordExpenseRequest.safeParse({ amount: 1, categoryId: 1, source: "web" }).success,
    ).toBe(false);
  });
});

describe("EditExpenseRequest（PATCH /api/expenses/:id）", () => {
  it("1 項目だけでも受け付ける", () => {
    expect(EditExpenseRequest.parse({ amount: 600 })).toEqual({ amount: 600 });
    expect(EditExpenseRequest.parse({ pointsUsed: 200 })).toEqual({ pointsUsed: 200 });
    expect(EditExpenseRequest.parse({ categoryId: 2 })).toEqual({ categoryId: 2 });
    expect(EditExpenseRequest.parse({ occurredOn: "2026-12-01" })).toEqual({
      occurredOn: "2026-12-01",
    });
    expect(EditExpenseRequest.parse({ fromSavings: true })).toEqual({ fromSavings: true });
  });
  it("片方だけの 0 は受け付け、1 回の要求で両方 0 にするのは拒む", () => {
    expect(EditExpenseRequest.safeParse({ amount: 0 }).success).toBe(true);
    expect(EditExpenseRequest.safeParse({ pointsUsed: 0 }).success).toBe(true);
    expect(EditExpenseRequest.safeParse({ amount: 0, pointsUsed: 1 }).success).toBe(true);
    expect(EditExpenseRequest.safeParse({ amount: 1, pointsUsed: 0 }).success).toBe(true);
    expect(EditExpenseRequest.safeParse({ amount: 0, pointsUsed: 0 }).success).toBe(false);
  });
  it("メモは null か空文字で消せる", () => {
    expect(EditExpenseRequest.parse({ memo: null })).toEqual({ memo: null });
    expect(EditExpenseRequest.parse({ memo: "  " })).toEqual({ memo: null });
  });
  it("項目が 1 つも無い要求を拒む", () => {
    expect(EditExpenseRequest.safeParse({}).success).toBe(false);
  });
  it("値の範囲や古い項目を拒む", () => {
    expect(EditExpenseRequest.safeParse({ amount: -1 }).success).toBe(false);
    expect(EditExpenseRequest.safeParse({ pointsUsed: -1 }).success).toBe(false);
    expect(EditExpenseRequest.safeParse({ categoryId: 0 }).success).toBe(false);
    expect(EditExpenseRequest.safeParse({ paymentKind: "debit" }).success).toBe(false);
    expect(EditExpenseRequest.safeParse({ occurredOn: "1899-12-31" }).success).toBe(false);
    expect(EditExpenseRequest.safeParse({ fromSavings: "true" }).success).toBe(false);
  });
});

describe("Expense・ListExpensesResponse・RecordExpenseResponse・ExpenseParams", () => {
  it("応答の支出と一覧", () => {
    expect(Expense.parse(sampleExpense)).toEqual(sampleExpense);
    expect(EditExpenseResponse.parse(sampleExpense)).toEqual(sampleExpense);
    expect(ListExpensesResponse.parse({ expenses: [sampleExpense] })).toEqual({
      expenses: [sampleExpense],
    });
    expect(
      RecordExpenseResponse.parse({
        expense: sampleExpense,
        box: sampleBox,
        fromSavingsTotal: 10_000,
      }),
    ).toEqual({
      expense: sampleExpense,
      box: sampleBox,
      fromSavingsTotal: 10_000,
    });
    expect(Expense.safeParse(omit(sampleExpense, "pointsUsed")).success).toBe(false);
    expect(Expense.safeParse(omit(sampleExpense, "fromSavings")).success).toBe(false);
    expect(RecordExpenseResponse.safeParse({ expense: sampleExpense }).success).toBe(false);
    expect(
      RecordExpenseResponse.safeParse({
        expense: sampleExpense,
        box: sampleBox,
      }).success,
    ).toBe(false);
    expect(
      RecordExpenseResponse.safeParse({
        expense: sampleExpense,
        box: sampleBox,
        fromSavingsTotal: -1,
      }).success,
    ).toBe(false);
  });
  it("パスパラメータは 1 以上の 10 進数文字列", () => {
    expect(ExpenseParams.parse({ id: "12" })).toEqual({ id: 12 });
    expect(ExpenseParams.safeParse({ id: "0" }).success).toBe(false);
  });
});
