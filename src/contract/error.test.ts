import { describe, expect, it } from "vitest";
import {
  ApiError,
  CompletionError,
  ErrorResponse,
  LowVariableWarning,
  NotFoundResource,
  TotalLimitScope,
} from "./error";

const warning = { recurringCostId: 1, name: "電気代", amount: 0, previous: 8_000 };

describe("CompletionError（精算を確定できない理由）", () => {
  it.each([
    "CycleMismatch",
    "SalaryMissing",
    "CostTotalOutOfRange",
    "DebitBalanceMissing",
    "DebitBalanceStale",
    "ExternalMissing",
    "SamePayPeriodNotAcknowledged",
  ])("%s は種類だけを持つ", (type) => {
    expect(CompletionError.parse({ type })).toEqual({ type });
    expect(CompletionError.safeParse({ type, name: "x" }).success).toBe(false);
  });
  it("CostLineUnconfirmed は行の名前を持つ", () => {
    expect(CompletionError.parse({ type: "CostLineUnconfirmed", name: "電気代" })).toEqual({
      type: "CostLineUnconfirmed",
      name: "電気代",
    });
    expect(CompletionError.safeParse({ type: "CostLineUnconfirmed" }).success).toBe(false);
  });
  it("ExternalTotalChanged は最新の合計を持つ", () => {
    expect(CompletionError.parse({ type: "ExternalTotalChanged", latest: 8_500 })).toEqual({
      type: "ExternalTotalChanged",
      latest: 8_500,
    });
    expect(CompletionError.safeParse({ type: "ExternalTotalChanged" }).success).toBe(false);
  });
  it("LowVariableNotAcknowledged は 1 件以上の警告を持つ", () => {
    expect(
      CompletionError.parse({ type: "LowVariableNotAcknowledged", warnings: [warning] }),
    ).toEqual({ type: "LowVariableNotAcknowledged", warnings: [warning] });
    expect(
      CompletionError.safeParse({ type: "LowVariableNotAcknowledged", warnings: [] }).success,
    ).toBe(false);
  });
  it("知らない種類を拒む", () => {
    expect(CompletionError.safeParse({ type: "Unknown" }).success).toBe(false);
  });
});

describe("LowVariableWarning", () => {
  it("定期支出・名前・入力額・前回額を持つ", () => {
    expect(LowVariableWarning.parse(warning)).toEqual(warning);
    expect(LowVariableWarning.safeParse({ ...warning, previous: undefined }).success).toBe(false);
  });
});

describe("列挙値", () => {
  it("合計の上限の種類（要件 §6 合計の上限）", () => {
    expect(TotalLimitScope.options).toEqual([
      "cycle_expenses",
      "week_expenses",
      "cycle_top_ups",
      "master",
      "step2",
    ]);
  });
  it("見つからない対象", () => {
    expect(NotFoundResource.options).toEqual([
      "expense",
      "top_up",
      "category",
      "recurring_cost",
      "settlement_draft",
      "settlement",
      "transfer",
      "push_subscription",
      "cycle",
    ]);
  });
});

describe("ApiError・ErrorResponse（失敗の応答、domain-design §8）", () => {
  it.each([
    "Unauthorized",
    "NotSetUp",
    "AlreadySetUp",
    "DefaultCategoryNotSet",
    "CategoryArchived",
    "RecurringCostsChanged",
    "ShortcutDefaultCategoryArchived",
    "NotLatest",
    "NextCycleNotEmpty",
    "CompleteConflict",
    "UndoConflict",
    "InternalError",
  ])("%s は種類だけを持つ", (type) => {
    expect(ErrorResponse.parse({ error: { type } })).toEqual({ error: { type } });
    expect(ApiError.safeParse({ type, x: 1 }).success).toBe(false);
  });
  it.each([
    [{ type: "InvalidRequest", issues: [{ path: ["amount", 0], message: "Too small" }] }],
    [{ type: "InvalidRequest", issues: [] }],
    [{ type: "NotFound", resource: "expense" }],
    [{ type: "OccurredOnOutOfRange", earliest: "2026-11-27", latest: "2026-12-06" }],
    [{ type: "AboveTotalLimit", scope: "week_expenses" }],
    [{ type: "CategoryNameDuplicated", name: "食費" }],
    [{ type: "ActiveCategoryMissing", categoryId: 1 }],
    [{ type: "ActiveRecurringCostMissing", recurringCostId: 1 }],
    [{ type: "CategoriesChanged" }],
    [{ type: "ExternalTotalChanged", latest: 0 }],
    [{ type: "SettlementNotReady", errors: [{ type: "SalaryMissing" }] }],
  ])("%j を受け付ける", (error) => {
    expect(ApiError.parse(error)).toEqual(error);
  });
  it.each([
    [{ type: "InvalidRequest" }],
    [{ type: "InvalidRequest", issues: [{ path: [true], message: "x" }] }],
    [{ type: "InvalidRequest", issues: [{ path: [], message: 1 }] }],
    [{ type: "NotFound" }],
    [{ type: "NotFound", resource: "user" }],
    [{ type: "OccurredOnOutOfRange", earliest: "2026-11-27" }],
    [{ type: "OccurredOnOutOfRange", latest: "2026-11-27" }],
    [{ type: "AboveTotalLimit" }],
    [{ type: "AboveTotalLimit", scope: "external_actual" }],
    [{ type: "CategoryNameDuplicated" }],
    [{ type: "CategoryNameDuplicated", name: "" }],
    [{ type: "ActiveCategoryMissing" }],
    [{ type: "ActiveRecurringCostMissing" }],
    [{ type: "ActiveRecurringCostMissing", recurringCostId: 0 }],
    [{ type: "ActiveCategoryMissing", categoryId: 0 }],
    [{ type: "CategoriesChanged", categoryId: 1 }],
    [{ type: "ExternalTotalChanged" }],
    [{ type: "SettlementNotReady", errors: [] }],
    [{ type: "Unknown" }],
  ])("%j を拒む", (error) => {
    expect(ApiError.safeParse(error).success).toBe(false);
  });
  it("本文は error だけを持つ", () => {
    expect(ErrorResponse.safeParse({ error: { type: "NotSetUp" }, x: 1 }).success).toBe(false);
    expect(ErrorResponse.safeParse({ type: "NotSetUp" }).success).toBe(false);
  });
});
