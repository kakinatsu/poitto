import { describe, expect, it } from "vitest";
import {
  CostGroup,
  ListRecurringCostsResponse,
  RECURRING_COSTS_MAX,
  RecurringCostKind,
  RecurringCostsMarkdownResponse,
  UpdateRecurringCostsRequest,
} from "./recurring-cost";

const common = { id: 1, name: "家賃", costGroup: "living", chargeDay: 27, archived: false };
const fixed = { ...common, kind: "fixed", amount: 60_000 };
const annual = { ...common, kind: "annual_reserve", annualAmount: 5_000, renewalMonth: 4 };
const variable = { ...common, kind: "variable", referenceAmount: 8_000 };
const occasional = { ...common, kind: "occasional", referenceAmount: null };

const request = (...items: unknown[]) =>
  UpdateRecurringCostsRequest.safeParse({ recurringCosts: items }).success;

describe("列挙値", () => {
  it("区分は 4 種類", () => {
    expect(CostGroup.options).toEqual(["living", "subscription", "debt_minimum", "other"]);
  });
  it("発生パターンは 4 種類", () => {
    expect(RecurringCostKind.options).toEqual([
      "fixed",
      "annual_reserve",
      "variable",
      "occasional",
    ]);
  });
});

describe("UpdateRecurringCostsRequest（PUT /api/recurring-costs）", () => {
  it("4 つの発生パターンを受け付ける", () => {
    const body = { recurringCosts: [fixed, annual, variable, occasional] };
    expect(UpdateRecurringCostsRequest.parse(body)).toEqual(body);
  });
  it.each(CostGroup.options)("区分 %s を受け付ける", (costGroup) => {
    expect(request({ ...fixed, costGroup })).toBe(true);
  });
  it("新しい定期支出は id を null にする。id は省略できない", () => {
    expect(request({ ...fixed, id: null })).toBe(true);
    const { id: _, ...withoutId } = fixed;
    expect(request(withoutId)).toBe(false);
  });
  it("毎月定額の既定額は 0〜1億円", () => {
    expect(request({ ...fixed, amount: 0 })).toBe(true);
    expect(request({ ...fixed, amount: 100_000_001 })).toBe(false);
    expect(request({ ...fixed, amount: null })).toBe(false);
  });
  it("年払いの年額は 1〜1億円、更新月は 1〜12（schema §3.3）", () => {
    expect(request({ ...annual, annualAmount: 1 })).toBe(true);
    expect(request({ ...annual, annualAmount: 0 })).toBe(false);
    expect(request({ ...annual, annualAmount: 100_000_001 })).toBe(false);
    expect(request({ ...annual, renewalMonth: 0 })).toBe(false);
    expect(request({ ...annual, renewalMonth: 13 })).toBe(false);
  });
  it("毎月変動・不定期の目安額は null か 0〜1億円", () => {
    for (const item of [variable, occasional]) {
      expect(request({ ...item, referenceAmount: null })).toBe(true);
      expect(request({ ...item, referenceAmount: 0 })).toBe(true);
      expect(request({ ...item, referenceAmount: -1 })).toBe(false);
      const { referenceAmount: _, ...rest } = item;
      expect(request(rest)).toBe(false);
    }
  });
  it("ほかの発生パターンの項目を混ぜると拒む", () => {
    expect(request({ ...fixed, renewalMonth: 4 })).toBe(false);
    expect(request({ ...annual, amount: 5_000 })).toBe(false);
    expect(request({ ...variable, amount: 1 })).toBe(false);
    expect(request({ ...occasional, annualAmount: 1 })).toBe(false);
    expect(request({ ...variable, kind: "fixed" })).toBe(false);
  });
  it("年払いの積立額は応答だけの項目で、要求では拒む", () => {
    expect(request({ ...annual, installment: 417 })).toBe(false);
  });
  it.each([
    ["name", ""],
    ["costGroup", "food"],
    ["chargeDay", 0],
    ["chargeDay", 32],
    ["chargeDay", 1.5],
    ["chargeDay", undefined],
    ["archived", "false"],
    ["kind", "monthly"],
  ])("%s が %j なら拒む", (key, value) => {
    expect(request({ ...fixed, [key]: value })).toBe(false);
  });
  it("アーカイブ済みは送らなくてよい。使っている 1 件と新規 1 件の 2 件で足りる", () => {
    expect(request(fixed, { ...variable, id: null })).toBe(true);
  });
  it("GET はアーカイブ済みを含めて 100 件を超えてもよい", () => {
    const recurringCosts = Array.from({ length: 101 }, (_, i) => ({
      ...fixed,
      id: i + 1,
      archived: i > 0,
    }));
    expect(ListRecurringCostsResponse.safeParse({ recurringCosts }).success).toBe(true);
  });
  it(`${RECURRING_COSTS_MAX} 件まで受け付ける`, () => {
    expect(RECURRING_COSTS_MAX).toBe(100);
    const many = (n: number) => Array.from({ length: n }, () => ({ ...fixed, id: null }));
    expect(request(...many(100))).toBe(true);
    expect(request(...many(101))).toBe(false);
  });
});

describe("ListRecurringCostsResponse", () => {
  it("年払いには 1 サイクルあたりの積立額が付く", () => {
    const body = { recurringCosts: [fixed, { ...annual, installment: 417 }, variable, occasional] };
    expect(ListRecurringCostsResponse.parse(body)).toEqual(body);
    expect(ListRecurringCostsResponse.safeParse({ recurringCosts: [annual] }).success).toBe(false);
    expect(
      ListRecurringCostsResponse.safeParse({ recurringCosts: [{ ...annual, installment: 0 }] })
        .success,
    ).toBe(false);
  });
  it("id は必須", () => {
    for (const item of [fixed, { ...annual, installment: 1 }, variable, occasional]) {
      expect(
        ListRecurringCostsResponse.safeParse({ recurringCosts: [{ ...item, id: null }] }).success,
      ).toBe(false);
    }
  });
});

describe("RecurringCostsMarkdownResponse", () => {
  it("空でない文字列だけを受け付け、知らないキーを拒む", () => {
    expect(RecurringCostsMarkdownResponse.safeParse({ markdown: "#" }).success).toBe(true);
    expect(RecurringCostsMarkdownResponse.safeParse({ markdown: "" }).success).toBe(false);
    expect(RecurringCostsMarkdownResponse.safeParse({ markdown: "#", extra: 1 }).success).toBe(
      false,
    );
  });
});
