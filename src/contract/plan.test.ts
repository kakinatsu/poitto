import { describe, expect, it } from "vitest";
import { INPUT_AMOUNT_LIMIT, TOTAL_AMOUNT_LIMIT } from "./amount";
import { BUDGET_BOXES_MAX } from "./budget-box";
import {
  GetPlanResponse,
  PlanInputRequest,
  PlanResponse,
  PreviewPlanRequest,
  PreviewPlanResponse,
  UpdatePlanRequest,
  UpdatePlanResponse,
} from "./plan";

const validPlanResponse = (): PlanResponse => ({
  salary: 250_000,
  recurringCosts: {
    total: 150_000,
    includedCount: 3,
    unestimatedVariables: [{ id: 3, name: "ガス代" }],
    occasional: [
      { id: 4, name: "水道代", referenceAmount: 8_000 },
      { id: 5, name: "NHK", referenceAmount: null },
    ],
  },
  budgetBoxes: [
    { kind: "weekday", id: 1, name: "昼ごはん", dailyAmount: 600, cycleAmount: 12_000 },
    { kind: "period", id: 2, name: "それ以外", cycleAmount: 38_000 },
  ],
  budgetBoxTotal: 50_000,
  surplus: 50_000,
  period: { start: "2027-01-28", end: "2027-02-27", weekdays: 20 },
  previousActual: {
    startedOn: "2026-11-28",
    completedOn: "2026-12-28",
    salary: 248_000,
    recurringCostTotal: 151_200,
    variableTotal: 47_200,
  },
});

describe("PlanResponse（GET /api/plan・POST /api/plan/preview・PUT /api/plan の応答）", () => {
  it("正常な応答・負の余る額・実績なし・0 の境界値を受け付ける", () => {
    const base = validPlanResponse();
    expect(GetPlanResponse.parse(base)).toEqual(base);
    expect(PreviewPlanResponse.parse({ ...base, surplus: -2_000, previousActual: null })).toEqual({
      ...base,
      surplus: -2_000,
      previousActual: null,
    });
    const zeroBoundary = {
      salary: 0,
      recurringCosts: {
        total: 0,
        includedCount: 0,
        unestimatedVariables: [],
        occasional: [],
      },
      budgetBoxes: [],
      budgetBoxTotal: 0,
      surplus: 0,
      period: { start: "2027-01-28", end: "2027-02-27", weekdays: 0 },
      previousActual: {
        startedOn: "2026-11-28",
        completedOn: "2026-12-28",
        salary: 0,
        recurringCostTotal: 0,
        variableTotal: -500,
      },
    };
    expect(UpdatePlanResponse.parse(zeroBoundary)).toEqual(zeroBoundary);
  });

  it("範囲外・小数・未知のキーを拒む", () => {
    const base = validPlanResponse();
    const invalidCases: readonly unknown[] = [
      { ...base, extra: 1 },
      { ...base, salary: -1 },
      { ...base, salary: INPUT_AMOUNT_LIMIT + 1 },
      { ...base, recurringCosts: { ...base.recurringCosts, total: TOTAL_AMOUNT_LIMIT + 1 } },
      { ...base, recurringCosts: { ...base.recurringCosts, includedCount: -1 } },
      { ...base, recurringCosts: { ...base.recurringCosts, includedCount: 1.5 } },
      {
        ...base,
        recurringCosts: {
          ...base.recurringCosts,
          unestimatedVariables: [{ id: 1, name: "ガス代", extra: 1 }],
        },
      },
      {
        ...base,
        recurringCosts: {
          ...base.recurringCosts,
          occasional: [{ id: 4, name: "水道代", referenceAmount: -1 }],
        },
      },
      {
        ...base,
        recurringCosts: {
          ...base.recurringCosts,
          occasional: [{ id: 4, name: "水道代", referenceAmount: 8_000, extra: 1 }],
        },
      },
      { ...base, recurringCosts: { ...base.recurringCosts, extra: 1 } },
      {
        ...base,
        budgetBoxes: [
          {
            kind: "weekday",
            id: 1,
            name: "昼ごはん",
            dailyAmount: 600,
            cycleAmount: 12_000,
            extra: 1,
          },
        ],
      },
      {
        ...base,
        budgetBoxes: [{ kind: "period", id: 2, name: "それ以外", cycleAmount: 38_000, extra: 1 }],
      },
      { ...base, budgetBoxTotal: -1 },
      { ...base, surplus: 1.5 },
      { ...base, period: { ...base.period, weekdays: -1 } },
      { ...base, period: { ...base.period, weekdays: 1.5 } },
      { ...base, period: { ...base.period, extra: 1 } },
      {
        ...base,
        previousActual: {
          startedOn: "2026-11-28",
          completedOn: "2026-12-28",
          salary: 248_000,
          recurringCostTotal: 151_200,
          variableTotal: 47_200,
          extra: 1,
        },
      },
    ];
    for (const value of invalidCases) {
      expect(PlanResponse.safeParse(value).success).toBe(false);
    }
  });
});

describe("PlanInputRequest（POST /api/plan/preview・PUT /api/plan の入力）", () => {
  it("給料と枠の額を受け付け、件数上限まで許可する", () => {
    const valid = {
      defaultSalary: 250_000,
      budgetBoxes: [
        { id: 1, amount: 600 },
        { id: 2, amount: 38_000 },
      ],
    };
    expect(PreviewPlanRequest.parse(valid)).toEqual(valid);
    expect(UpdatePlanRequest.parse(valid)).toEqual(valid);

    const maxBoxes = Array.from({ length: BUDGET_BOXES_MAX }, (_, i) => ({
      id: i + 1,
      amount: 0,
    }));
    expect(
      PlanInputRequest.safeParse({ defaultSalary: INPUT_AMOUNT_LIMIT, budgetBoxes: maxBoxes })
        .success,
    ).toBe(true);
  });

  it("範囲外・件数上限超え・未知のキーを拒む", () => {
    const tooMany = Array.from({ length: BUDGET_BOXES_MAX + 1 }, (_, i) => ({
      id: i + 1,
      amount: 0,
    }));
    const invalidCases: readonly unknown[] = [
      { defaultSalary: -1, budgetBoxes: [] },
      { defaultSalary: INPUT_AMOUNT_LIMIT + 1, budgetBoxes: [] },
      { defaultSalary: 100, budgetBoxes: [{ id: 0, amount: 100 }] },
      { defaultSalary: 100, budgetBoxes: [{ id: 1, amount: -1 }] },
      { defaultSalary: 100, budgetBoxes: [{ id: 1, amount: INPUT_AMOUNT_LIMIT + 1 }] },
      { defaultSalary: 100, budgetBoxes: [{ id: 1, amount: 100, extra: 1 }] },
      { defaultSalary: 100, budgetBoxes: [], extra: 1 },
      { defaultSalary: 100, budgetBoxes: tooMany },
    ];
    for (const value of invalidCases) {
      expect(PlanInputRequest.safeParse(value).success).toBe(false);
    }
  });
});
