import { describe, expect, it } from "vitest";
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
  UpdateSettlementStep4Request,
  UpdateSettlementStepResponse,
  WizardStep,
} from "./settlement-draft";

// 1 つのキーを除いたオブジェクト（必須の項目を確かめるため）
const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

const result = {
  debitSpent: 52_000,
  unrecordedAmount: -1_000,
  mainSurplus: 40_000,
  variableSurplus: -3_000,
  totalSweep: 37_000,
  debitRefill: 48_000,
  allocation: { kind: "surplus", extraRepayment: 0, savings: 37_000 },
  transfers: [
    { kind: "debit_refill", amount: 48_000 },
    { kind: "savings", amount: 37_000 },
  ],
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
          costGroup: "living",
        },
        name: "家賃",
        amount: 60_000,
        edited: false,
      },
      { state: "unconfirmed", source: { kind: "pre_start" }, name: "使い始める前の利用分" },
    ],
    previousActuals: [],
    occasionalHints: [],
    renewalReminders: [2],
  },
  step3: {
    debitOpeningBalance: 20_000,
    topUpTotal: 0,
    debitRecordedTotal: 15_000,
    debitTheoreticalBalance: 5_000,
    actualBalance: null,
  },
  step4: {
    recordedTotal: 8_000,
    byCategory: [{ categoryId: 2, total: 8_000 }],
    confirmed: null,
  },
  nextVariableBudget: 50_000,
  sweepRule: { kind: "savings_only" },
  preview: {
    kind: "not_ready",
    errors: [
      { type: "SalaryMissing" },
      { type: "CostLineUnconfirmed", name: "使い始める前の利用分" },
    ],
  },
};

describe("WizardStep", () => {
  it("1〜6", () => {
    expect(WizardStep.safeParse(1).success).toBe(true);
    expect(WizardStep.safeParse(6).success).toBe(true);
    expect(WizardStep.safeParse(0).success).toBe(false);
    expect(WizardStep.safeParse(7).success).toBe(false);
    expect(WizardStep.safeParse(1.5).success).toBe(false);
  });
});

describe("SettlementPreview（ステップ 5 の見込み）", () => {
  it("確定できるなら計算結果、できないなら理由の一覧", () => {
    expect(SettlementPreview.parse({ kind: "ready", result })).toEqual({ kind: "ready", result });
    expect(SettlementPreview.safeParse({ kind: "ready" }).success).toBe(false);
    expect(SettlementPreview.safeParse({ kind: "not_ready", errors: [] }).success).toBe(false);
  });
});

describe("SettlementDraftResponse（精算の下書き）", () => {
  it.each([
    SettlementDraftResponse,
    GetSettlementDraftResponse,
    StartSettlementResponse,
    UpdateSettlementStepResponse,
  ])("下書きの形を受け付ける", (schema) => {
    expect(schema.parse(draft)).toEqual(draft);
  });
  it("入力済みの実残高と外部払いの確認は、古くなったかを持つ", () => {
    const filled = {
      ...draft,
      step3: { ...draft.step3, actualBalance: { value: 4_000, stale: true } },
      step4: { ...draft.step4, confirmed: { recordedTotal: 8_000, actual: 8_200, stale: false } },
      preview: { kind: "ready", result },
    };
    expect(SettlementDraftResponse.parse(filled)).toEqual(filled);
    expect(
      SettlementDraftResponse.safeParse({
        ...draft,
        step3: { ...draft.step3, actualBalance: { value: 4_000 } },
      }).success,
    ).toBe(false);
    expect(
      SettlementDraftResponse.safeParse({
        ...draft,
        step4: { ...draft.step4, confirmed: { recordedTotal: 8_000, actual: 8_200 } },
      }).success,
    ).toBe(false);
  });
  it.each(Object.keys(draft))("%s は必須", (key) => {
    const rest = omit(draft, key);
    expect(SettlementDraftResponse.safeParse(rest).success).toBe(false);
  });
  it.each(["step1", "step2", "step3", "step4"])("%s の中身も確かめる", (key) => {
    expect(SettlementDraftResponse.safeParse({ ...draft, [key]: {} }).success).toBe(false);
  });
  it("step4 のカテゴリ別の内訳の形", () => {
    expect(
      SettlementDraftResponse.safeParse({
        ...draft,
        step4: { ...draft.step4, byCategory: [{ categoryId: 2 }] },
      }).success,
    ).toBe(false);
  });
});

describe("StartSettlementRequest（POST /api/settlement/draft）", () => {
  it("空の本文だけを受け付ける", () => {
    expect(StartSettlementRequest.parse({})).toEqual({});
    expect(StartSettlementRequest.safeParse({ step: 1 }).success).toBe(false);
  });
});

describe("SettlementStepParams", () => {
  it.each(["1", "2", "3", "4"])("ステップ %s を受け付ける", (step) => {
    expect(SettlementStepParams.parse({ step })).toEqual({ step });
  });
  it.each(["0", "5", "6", "01", ""])("ステップ %j を拒む（入力のあるステップは 1〜4）", (step) => {
    expect(SettlementStepParams.safeParse({ step }).success).toBe(false);
  });
});

describe("各ステップの要求", () => {
  it("ステップ 1：給料・臨時収入・メモ（要件 §5.3-1）", () => {
    const body = { salary: 250_000, extraIncome: 0, extraIncomeMemo: " 立替 " };
    expect(UpdateSettlementStep1Request.parse(body)).toEqual({ ...body, extraIncomeMemo: "立替" });
    expect(UpdateSettlementStep1Request.safeParse({ ...body, salary: -1 }).success).toBe(false);
    expect(UpdateSettlementStep1Request.safeParse({ ...body, salary: 100_000_001 }).success).toBe(
      false,
    );
    expect(UpdateSettlementStep1Request.safeParse({ ...body, extraIncome: 0.5 }).success).toBe(
      false,
    );
    const { extraIncomeMemo: _, ...withoutMemo } = body;
    expect(UpdateSettlementStep1Request.safeParse(withoutMemo).success).toBe(false);
  });
  it("ステップ 2：行の並び（要件 §5.3-2）", () => {
    const body = {
      lines: [
        { kind: "recurring_cost", recurringCostId: 1, amount: { entry: "master" } },
        { kind: "recurring_cost", recurringCostId: 2, amount: { entry: "manual", value: 1_000 } },
        { kind: "pre_start", amount: 0 },
        { kind: "adhoc", name: "更新の不足分", amount: 300 },
      ],
    };
    expect(UpdateSettlementStep2Request.parse(body)).toEqual(body);
    expect(UpdateSettlementStep2Request.safeParse({ lines: [] }).success).toBe(true);
    const many = (n: number) => ({
      lines: Array.from({ length: n }, () => ({ kind: "adhoc", name: "x", amount: 1 })),
    });
    expect(UpdateSettlementStep2Request.safeParse(many(200)).success).toBe(true);
    expect(UpdateSettlementStep2Request.safeParse(many(201)).success).toBe(false);
  });
  it("ステップ 3：実残高は 0〜1億円（要件 §5.3-3）", () => {
    expect(UpdateSettlementStep3Request.parse({ debitActualBalance: 0 })).toEqual({
      debitActualBalance: 0,
    });
    expect(UpdateSettlementStep3Request.safeParse({ debitActualBalance: -1 }).success).toBe(false);
    expect(
      UpdateSettlementStep3Request.safeParse({ debitActualBalance: 100_000_001 }).success,
    ).toBe(false);
    expect(UpdateSettlementStep3Request.safeParse({}).success).toBe(false);
  });
  it("ステップ 4：外部払い実績は 1兆円まで（1億円の上限を適用しない。要件 §6 外部払い実績）", () => {
    const body = { recordedTotal: 120_000_000, externalActual: 120_000_000 };
    expect(UpdateSettlementStep4Request.parse(body)).toEqual(body);
    expect(
      UpdateSettlementStep4Request.safeParse({ ...body, externalActual: 1_000_000_000_000 })
        .success,
    ).toBe(true);
    expect(
      UpdateSettlementStep4Request.safeParse({ ...body, externalActual: 1_000_000_000_001 })
        .success,
    ).toBe(false);
    expect(UpdateSettlementStep4Request.safeParse({ ...body, externalActual: -1 }).success).toBe(
      false,
    );
    expect(UpdateSettlementStep4Request.safeParse({ externalActual: 0 }).success).toBe(false);
  });
  it("外部払い実績の 1兆円超は、この項目だけの上限として contract の検証で拒む（coding-guide §4.6）", () => {
    const parsed = UpdateSettlementStep4Request.safeParse({
      recordedTotal: 0,
      externalActual: 1_000_000_000_001,
    });
    expect(parsed.success).toBe(false);
    // 合計の上限（AboveTotalLimit）ではなく、この項目だけの上限で落ちる。
    // domain-design §8 は今このケースを AboveTotalLimit（422）に含めており、docs の Issue で揃える（PR #28）
    expect(parsed.error?.issues.map((i) => [i.code, i.path])).toEqual([
      ["too_big", ["externalActual"]],
    ]);
  });
});

describe("CompleteSettlementRequest（POST /api/settlement/draft/complete）", () => {
  it("2 つの確認の同意を必ず送る", () => {
    const body = { acknowledged: { lowVariable: false, samePayPeriod: true } };
    expect(CompleteSettlementRequest.parse(body)).toEqual(body);
    expect(CompleteSettlementRequest.safeParse({}).success).toBe(false);
    expect(
      CompleteSettlementRequest.safeParse({ acknowledged: { lowVariable: true } }).success,
    ).toBe(false);
    expect(
      CompleteSettlementRequest.safeParse({ acknowledged: { lowVariable: 1, samePayPeriod: 1 } })
        .success,
    ).toBe(false);
  });
});
