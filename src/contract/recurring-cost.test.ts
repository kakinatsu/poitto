import { describe, expect, it } from "vitest";
import {
  CostGroup,
  INTERVAL_MONTHS_MAX,
  INTERVAL_MONTHS_MIN,
  ListRecurringCostsResponse,
  RECURRING_COSTS_MAX,
  RecurringCostKind,
  RecurringCostsMarkdownResponse,
  UpdateRecurringCostsRequest,
} from "./recurring-cost";

const common = { id: 1, name: "家賃", costGroup: "living", chargeDay: 27, archived: false };
const fixed = { ...common, kind: "fixed", amount: 60_000 };
const annual = {
  ...common,
  kind: "annual_reserve",
  chargeAmount: 5_000,
  intervalMonths: 12,
  renewalMonth: 4,
  renewalYear: null,
};
const annualResponse = {
  ...annual,
  installment: 417,
  nextChargeMonth: { year: 2027, month: 4 },
  nextChargeDate: "2027-04-27",
};
const variable = { ...common, kind: "variable", referenceAmount: 8_000 };
const occasional = { ...common, kind: "occasional", referenceAmount: null };
const today = "2026-12-30";

const request = (...items: unknown[]) =>
  UpdateRecurringCostsRequest.safeParse({ recurringCosts: items }).success;

describe("列挙値と定数", () => {
  it("区分は 4 種類、発生パターンは 4 種類、間隔の範囲は 2〜60", () => {
    expect(CostGroup.options).toEqual(["living", "subscription", "debt_minimum", "other"]);
    expect(RecurringCostKind.options).toEqual([
      "fixed",
      "annual_reserve",
      "variable",
      "occasional",
    ]);
    expect([INTERVAL_MONTHS_MIN, INTERVAL_MONTHS_MAX]).toEqual([2, 60]);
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
  it("まとめ払い積立の額は 1〜1億円、月は 1〜12、間隔は 2〜60（schema §3.4）", () => {
    expect(request({ ...annual, chargeAmount: 1 })).toBe(true);
    expect(request({ ...annual, chargeAmount: 0 })).toBe(false);
    expect(request({ ...annual, chargeAmount: 100_000_001 })).toBe(false);
    expect(request({ ...annual, renewalMonth: 0 })).toBe(false);
    expect(request({ ...annual, renewalMonth: 13 })).toBe(false);
    expect(request({ ...annual, intervalMonths: 1 })).toBe(false);
    expect(request({ ...annual, intervalMonths: 61, renewalYear: 2027 })).toBe(false);
    expect(request({ ...annual, intervalMonths: 2.5, renewalYear: 2027 })).toBe(false);
    expect(request({ ...annual, intervalMonths: 60, renewalYear: 2027 })).toBe(true);
    expect(request({ ...annual, renewalYear: 1899 })).toBe(false);
    expect(request({ ...annual, renewalYear: 10000 })).toBe(false);
  });
  it("間隔が 12 の約数なら renewalYear は null 可、約数でなければ必須", () => {
    for (const n of [2, 3, 4, 6, 12]) {
      expect(request({ ...annual, intervalMonths: n, renewalYear: null })).toBe(true);
      expect(request({ ...annual, intervalMonths: n, renewalYear: 2027 })).toBe(true);
    }
    for (const n of [5, 7, 8, 9, 10, 11, 13, 24, 60]) {
      expect(request({ ...annual, intervalMonths: n, renewalYear: null })).toBe(false);
      expect(request({ ...annual, intervalMonths: n, renewalYear: 2027 })).toBe(true);
    }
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
    expect(request({ ...occasional, chargeAmount: 1 })).toBe(false);
    expect(request({ ...variable, kind: "fixed" })).toBe(false);
  });
  it("積立額と次回引き落とし情報は応答だけの項目で、要求では拒む", () => {
    expect(request({ ...annual, installment: 417 })).toBe(false);
    expect(request({ ...annual, nextChargeMonth: { year: 2027, month: 4 } })).toBe(false);
    expect(request({ ...annual, nextChargeDate: "2027-04-27" })).toBe(false);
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
    expect(ListRecurringCostsResponse.safeParse({ today, recurringCosts }).success).toBe(true);
  });
  it(`${RECURRING_COSTS_MAX} 件まで受け付ける`, () => {
    expect(RECURRING_COSTS_MAX).toBe(100);
    const many = (n: number) => Array.from({ length: n }, () => ({ ...fixed, id: null }));
    expect(request(...many(100))).toBe(true);
    expect(request(...many(101))).toBe(false);
  });
});

describe("ListRecurringCostsResponse", () => {
  it("まとめ払い積立には積立額と次の引き落とし年月・日付が付き、12 の約数でないのに年がないものは拒む", () => {
    const body = { today, recurringCosts: [fixed, annualResponse, variable, occasional] };
    expect(ListRecurringCostsResponse.parse(body)).toEqual(body);
    expect(
      ListRecurringCostsResponse.parse({
        today,
        recurringCosts: [{ ...annualResponse, nextChargeMonth: null, nextChargeDate: null }],
      }).recurringCosts[0],
    ).toMatchObject({ nextChargeMonth: null, nextChargeDate: null });
    expect(ListRecurringCostsResponse.safeParse({ today, recurringCosts: [annual] }).success).toBe(
      false,
    );
    expect(
      ListRecurringCostsResponse.safeParse({
        today,
        recurringCosts: [{ ...annualResponse, installment: 0 }],
      }).success,
    ).toBe(false);
    expect(
      ListRecurringCostsResponse.safeParse({
        today,
        recurringCosts: [{ ...annualResponse, intervalMonths: 5, renewalYear: null }],
      }).success,
    ).toBe(false);
    expect(
      ListRecurringCostsResponse.safeParse({
        today: "2026-02-30",
        recurringCosts: [],
      }).success,
    ).toBe(false);
  });
  it("id は必須", () => {
    for (const item of [fixed, annualResponse, variable, occasional]) {
      expect(
        ListRecurringCostsResponse.safeParse({ today, recurringCosts: [{ ...item, id: null }] })
          .success,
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
