import { describe, expect, it } from "vitest";
import { COST_LINES_MAX } from "./cost-line";
import {
  CompleteSettlementRequest,
  GetSettlementDraftResponse,
  SettlementDraftResponse,
  SettlementPreview,
  SettlementStepParams,
  StartSettlementRequest,
  StartSettlementResponse,
  UpdateSettlementStep1Request,
  UpdateSettlementStep2Request,
  UpdateSettlementStep3Request,
  UpdateSettlementStepResponse,
  WizardStep,
} from "./settlement-draft";

const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

const result = {
  netBalance: 118_000,
  unreflectedCostTotal: 0,
  chargedCostTotal: 60_000,
  previousOutflow: 20_000,
  expectedNetBalance: 119_000,
  unrecordedAmount: 1_000,
  fromSavingsTotal: 0,
  flowSweep: 37_000,
  mainRequired: 30_000,
  totalSweep: 37_000,
  debitRefill: 15_000,
  mainRemaining: 48_000,
  sweepReduction: 0,
  savingsNet: 37_000,
  allocation: { kind: "surplus", extraRepayment: 0, savings: 37_000 },
  transfers: [
    { kind: "debit_refill", amount: 15_000 },
    { kind: "savings", amount: 37_000 },
  ],
};

const balances = {
  main: 100_000,
  debit: 20_000,
  suica: 3_000,
  paypay: 2_000,
  cash: 5_000,
  cards: [{ cardId: 1, name: "Aカード", unpaid: 12_000 }],
};

const draft = {
  cycleId: 3,
  currentStep: 2,
  isFirstSettlement: true,
  samePayPeriod: false,
  step1: { salary: null, defaultSalary: 250_000, extraIncome: 0, extraIncomeMemo: null },
  step2: {
    lines: [
      {
        state: "confirmed",
        source: {
          kind: "recurring_cost",
          recurringCostId: 1,
          ruleKind: "fixed",
          chargeDay: 25,
          costGroup: "living",
        },
        name: "家賃",
        amount: 60_000,
        edited: false,
      },
      {
        state: "unconfirmed",
        source: {
          kind: "recurring_cost",
          recurringCostId: 2,
          ruleKind: "variable",
          chargeDay: 25,
          costGroup: "living",
        },
        name: "電気代",
      },
    ],
    previousActuals: [],
    occasionalHints: [],
    renewalReminders: [2],
  },
  step3: {
    balances,
    stale: false,
    cardsChanged: false,
    activeCards: [{ id: 1, name: "Aカード" }],
    recentCharges: [],
  },
  nextVariableBudget: 50_000,
  sweepRule: { kind: "savings_only" },
  preview: {
    kind: "not_ready",
    errors: [{ type: "SalaryMissing" }, { type: "CostLineUnconfirmed", name: "電気代" }],
  },
};

describe("WizardStep", () => {
  it("1〜5", () => {
    expect(WizardStep.safeParse(1).success).toBe(true);
    expect(WizardStep.safeParse(5).success).toBe(true);
    expect(WizardStep.safeParse(0).success).toBe(false);
    expect(WizardStep.safeParse(6).success).toBe(false);
    expect(WizardStep.safeParse(1.5).success).toBe(false);
  });
});

describe("SettlementPreview（ステップ 4 の見込み）", () => {
  it("確定できるなら計算結果と記録漏れ確認の要否・当日引き落としの年払い、できないなら理由の一覧", () => {
    const ready = {
      kind: "ready",
      result,
      needsUnrecordedConfirmation: true,
      chargesToday: [{ recurringCostId: 3, name: "年払いクラウド" }],
    };
    expect(SettlementPreview.parse(ready)).toEqual(ready);
    expect(SettlementPreview.safeParse({ kind: "ready", result }).success).toBe(false);
    expect(
      SettlementPreview.safeParse({ ...ready, chargesToday: [{ recurringCostId: 3 }] }).success,
    ).toBe(false);
    expect(
      SettlementPreview.safeParse({ kind: "ready", result, needsUnrecordedConfirmation: true })
        .success,
    ).toBe(false);
    expect(SettlementPreview.safeParse({ kind: "not_ready", errors: [] }).success).toBe(false);
  });
});

describe("SettlementDraftResponse", () => {
  it.each([
    SettlementDraftResponse,
    GetSettlementDraftResponse,
    StartSettlementResponse,
    UpdateSettlementStepResponse,
  ])("すべての項目を受け付ける", (schema) => {
    expect(schema.parse(draft)).toEqual(draft);
  });
  it("ステップ 3 が未入力でも良く、nextVariableBudget が上限超過なら null", () => {
    expect(
      SettlementDraftResponse.safeParse({
        ...draft,
        step3: { ...draft.step3, balances: null },
        nextVariableBudget: null,
      }).success,
    ).toBe(true);
  });
  it.each(Object.keys(draft))("%s は必須", (key) => {
    expect(SettlementDraftResponse.safeParse(omit(draft, key)).success).toBe(false);
  });
  it("引き落とし日を過ぎたばかりの定期支出は、項目がそろったものだけを受け付ける。額だけは null でもよい", () => {
    const charge = {
      recurringCostId: 3,
      name: "奨学金",
      chargedOn: "2026-12-27",
      amount: 10_000,
      unreflected: true,
    };
    const parse = (recentCharge: unknown) =>
      SettlementDraftResponse.safeParse({
        ...draft,
        step3: { ...draft.step3, recentCharges: [recentCharge] },
      });
    expect(parse(charge).data?.step3.recentCharges).toEqual([charge]);
    expect(parse({ ...charge, amount: null }).success).toBe(true);
    for (const key of Object.keys(charge)) {
      expect(parse(omit(charge, key)).success).toBe(false);
    }
  });
  it("入れ子の不正や知らないキーを拒む", () => {
    expect(SettlementDraftResponse.safeParse({ ...draft, step3: {} }).success).toBe(false);
    expect(SettlementDraftResponse.safeParse({ ...draft, x: 1 }).success).toBe(false);
  });
});

describe("開始とステップ 1〜3 の要求", () => {
  it("StartSettlementRequest は空オブジェクト", () => {
    expect(StartSettlementRequest.parse({})).toEqual({});
    expect(StartSettlementRequest.safeParse({ force: true }).success).toBe(false);
  });
  it("SettlementStepParams は 1〜3 だけを受け付け、4 は拒む", () => {
    for (const step of ["1", "2", "3"]) {
      expect(SettlementStepParams.parse({ step })).toEqual({ step });
    }
    expect(SettlementStepParams.safeParse({ step: "0" }).success).toBe(false);
    expect(SettlementStepParams.safeParse({ step: "4" }).success).toBe(false);
  });
  it("Step 1：給料・臨時収入・メモ", () => {
    const req = { salary: 250_000, extraIncome: 10_000, extraIncomeMemo: " 還付 " };
    expect(UpdateSettlementStep1Request.parse(req)).toEqual({
      salary: 250_000,
      extraIncome: 10_000,
      extraIncomeMemo: "還付",
    });
    expect(
      UpdateSettlementStep1Request.safeParse({ salary: 0, extraIncome: 0, extraIncomeMemo: null })
        .success,
    ).toBe(true);
    expect(UpdateSettlementStep1Request.safeParse({ salary: 0, extraIncome: 0 }).success).toBe(
      false,
    );
  });
  it("Step 2：行の一覧（最大 200 件）", () => {
    expect(
      UpdateSettlementStep2Request.parse({
        lines: [{ kind: "recurring_cost", recurringCostId: 1, amount: { entry: "master" } }],
      }),
    ).toEqual({
      lines: [{ kind: "recurring_cost", recurringCostId: 1, amount: { entry: "master" } }],
    });
    const tooMany = Array.from({ length: 201 }, (_, i) => ({
      kind: "adhoc",
      name: `x${i}`,
      amount: 0,
    }));
    expect(UpdateSettlementStep2Request.safeParse({ lines: tooMany }).success).toBe(false);
  });
  it("Step 3：5 つの場所の残高とカード未払い", () => {
    const req = {
      main: 100_000,
      debit: 20_000,
      suica: 3_000,
      paypay: 2_000,
      cash: 5_000,
      cards: [{ cardId: 1, unpaid: 12_000 }],
      unreflectedCostIds: [3, 4],
    };
    expect(UpdateSettlementStep3Request.parse(req)).toEqual(req);
    const withIds = (unreflectedCostIds: unknown) =>
      UpdateSettlementStep3Request.safeParse({ ...req, unreflectedCostIds }).success;
    expect(withIds([])).toBe(true);
    expect(withIds(undefined)).toBe(false);
    expect(withIds([0])).toBe(false);
    expect(withIds([3, 3])).toBe(false);
    const ids = Array.from({ length: COST_LINES_MAX + 1 }, (_, i) => i + 1);
    expect(withIds(ids.slice(1))).toBe(true);
    expect(withIds(ids)).toBe(false);
    expect(UpdateSettlementStep3Request.safeParse({ ...req, main: -1 }).success).toBe(false);
  });
});

describe("CompleteSettlementRequest（確定の確認ダイアログ）", () => {
  it("3 つの確認フラグが必須", () => {
    const req = { acknowledged: { lowVariable: false, samePayPeriod: false, unrecorded: true } };
    expect(CompleteSettlementRequest.parse(req)).toEqual(req);
    expect(
      CompleteSettlementRequest.safeParse({
        acknowledged: { lowVariable: false, samePayPeriod: false },
      }).success,
    ).toBe(false);
    expect(CompleteSettlementRequest.safeParse({ acknowledged: {} }).success).toBe(false);
  });
});
