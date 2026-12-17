import { describe, expect, it } from "vitest";
import {
  BUDGET_BOXES_MAX,
  BudgetBox,
  BudgetBoxKind,
  CycleBudgetBox,
  ListBudgetBoxesResponse,
  UpdateBudgetBoxesRequest,
  UpdateBudgetBoxesResponse,
} from "./budget-box";

const lunch = { id: 1, kind: "weekday", name: "昼ごはん", dailyAmount: 600 };
const other = { id: 2, kind: "period", name: "それ以外", cycleAmount: 30_000 };

describe("BudgetBox・CycleBudgetBox", () => {
  it("型は weekday と period", () => {
    expect(BudgetBoxKind.options).toEqual(["weekday", "period"]);
  });
  it("weekday は dailyAmount、period は cycleAmount を持つ", () => {
    expect(BudgetBox.parse(lunch)).toEqual(lunch);
    expect(BudgetBox.parse(other)).toEqual(other);
    expect(BudgetBox.safeParse({ ...lunch, cycleAmount: 100 }).success).toBe(false);
    expect(BudgetBox.safeParse({ ...other, dailyAmount: 100 }).success).toBe(false);
    expect(BudgetBox.safeParse({ ...lunch, dailyAmount: -1 }).success).toBe(false);
    expect(BudgetBox.safeParse({ ...lunch, dailyAmount: 100_000_001 }).success).toBe(false);
    expect(BudgetBox.safeParse({ ...other, cycleAmount: 100_000_001 }).success).toBe(false);
  });
  it("CycleBudgetBox はサイクルの枠の額（合計の上限 1兆円まで）を持つ", () => {
    const w = { kind: "weekday", budgetBoxId: 1, dailyAmount: 600, cycleAmount: 12_000 };
    const p = { kind: "period", budgetBoxId: 2, cycleAmount: 1_000_000_000_000 };
    expect(CycleBudgetBox.parse(w)).toEqual(w);
    expect(CycleBudgetBox.parse(p)).toEqual(p);
    expect(CycleBudgetBox.safeParse({ ...p, cycleAmount: 1_000_000_000_001 }).success).toBe(false);
    expect(CycleBudgetBox.safeParse({ ...p, dailyAmount: 0 }).success).toBe(false);
    expect(CycleBudgetBox.safeParse({ ...w, dailyAmount: 100_000_001 }).success).toBe(false);
    expect(CycleBudgetBox.safeParse({ ...w, budgetBoxId: 0 }).success).toBe(false);
  });
});

describe("ListBudgetBoxesResponse・UpdateBudgetBoxesRequest", () => {
  it("一覧取得と更新の応答が同じ形", () => {
    expect(ListBudgetBoxesResponse.parse({ budgetBoxes: [lunch, other] })).toEqual({
      budgetBoxes: [lunch, other],
    });
    expect(UpdateBudgetBoxesResponse.parse({ budgetBoxes: [lunch, other] })).toEqual({
      budgetBoxes: [lunch, other],
    });
  });
  it("更新要求は id・name・amount を受け付け、上限は 100 件", () => {
    expect(BUDGET_BOXES_MAX).toBe(100);
    const req = {
      budgetBoxes: [
        { id: 1, name: " 昼ごはん ", amount: 600 },
        { id: 2, name: "それ以外", amount: 30_000 },
      ],
    };
    expect(UpdateBudgetBoxesRequest.parse(req)).toEqual({
      budgetBoxes: [
        { id: 1, name: "昼ごはん", amount: 600 },
        { id: 2, name: "それ以外", amount: 30_000 },
      ],
    });
    expect(
      UpdateBudgetBoxesRequest.safeParse({
        budgetBoxes: [{ id: null, name: "追加", amount: 100 }],
      }).success,
    ).toBe(false);
    expect(
      UpdateBudgetBoxesRequest.safeParse({
        budgetBoxes: [{ id: 1, name: "昼", amount: 100, kind: "weekday" }],
      }).success,
    ).toBe(false);
    expect(
      UpdateBudgetBoxesRequest.safeParse({
        budgetBoxes: [{ id: 1, name: "", amount: 100 }],
      }).success,
    ).toBe(false);
    expect(
      UpdateBudgetBoxesRequest.safeParse({
        budgetBoxes: [{ id: 1, name: "昼", amount: -1 }],
      }).success,
    ).toBe(false);
    expect(
      UpdateBudgetBoxesRequest.safeParse({
        budgetBoxes: [{ id: 1, name: "昼", amount: 100_000_001 }],
      }).success,
    ).toBe(false);
    const many = (n: number) => ({
      budgetBoxes: Array.from({ length: n }, (_, i) => ({
        id: i + 1,
        name: `枠${i}`,
        amount: 0,
      })),
    });
    expect(UpdateBudgetBoxesRequest.safeParse(many(100)).success).toBe(true);
    expect(UpdateBudgetBoxesRequest.safeParse(many(101)).success).toBe(false);
    expect(UpdateBudgetBoxesRequest.safeParse({ budgetBoxes: [], x: 1 }).success).toBe(false);
  });
});
