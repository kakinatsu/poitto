import { describe, expect, it } from "vitest";
import {
  Allocation,
  PlannedTransfer,
  PreviousActual,
  SettlementResult,
  SettlementResultValues,
  TransferKind,
} from "./settlement-result";

const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

describe("Allocation（配分）", () => {
  it("黒字は追加返済と貯金、赤字は不足額だけを持つ", () => {
    expect(Allocation.parse({ kind: "surplus", extraRepayment: 0, savings: 0 })).toEqual({
      kind: "surplus",
      extraRepayment: 0,
      savings: 0,
    });
    expect(Allocation.parse({ kind: "deficit", shortfall: 1 })).toEqual({
      kind: "deficit",
      shortfall: 1,
    });
    expect(Allocation.safeParse({ kind: "surplus", extraRepayment: -1, savings: 0 }).success).toBe(
      false,
    );
    expect(Allocation.safeParse({ kind: "surplus", extraRepayment: 0, savings: -1 }).success).toBe(
      false,
    );
    expect(Allocation.safeParse({ kind: "deficit", shortfall: 0 }).success).toBe(false);
    expect(Allocation.safeParse({ kind: "deficit", shortfall: 1, savings: 0 }).success).toBe(false);
  });
});

describe("TransferKind・PlannedTransfer（振替）", () => {
  it("振替の種類は 5 つ", () => {
    expect(TransferKind.options).toEqual([
      "debit_refill",
      "debit_return",
      "extra_repayment",
      "savings",
      "savings_withdrawal",
    ]);
  });
  it.each(["debit_refill", "debit_return", "savings", "savings_withdrawal"])(
    "%s は金額だけを持ち、0 円は無い",
    (kind) => {
      expect(PlannedTransfer.parse({ kind, amount: 1 })).toEqual({ kind, amount: 1 });
      expect(PlannedTransfer.safeParse({ kind, amount: 0 }).success).toBe(false);
      expect(PlannedTransfer.safeParse({ kind, amount: 1, label: "x" }).success).toBe(false);
    },
  );
  it("追加返済は返済先の名称を持つ", () => {
    expect(PlannedTransfer.parse({ kind: "extra_repayment", label: "借入", amount: 1 })).toEqual({
      kind: "extra_repayment",
      label: "借入",
      amount: 1,
    });
    expect(PlannedTransfer.safeParse({ kind: "extra_repayment", amount: 1 }).success).toBe(false);
    expect(
      PlannedTransfer.safeParse({ kind: "extra_repayment", label: "借入", amount: 0 }).success,
    ).toBe(false);
  });
});

describe("SettlementResult・SettlementResultValues", () => {
  const values = {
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
    savingsNet: 25_900,
    allocation: { kind: "surplus", extraRepayment: 11_100, savings: 25_900 },
  };
  const result = {
    ...values,
    transfers: [{ kind: "debit_refill", amount: 15_000 }],
  };
  it("計算結果の数値と配分・振替", () => {
    expect(SettlementResultValues.parse(values)).toEqual(values);
    expect(SettlementResult.parse(result)).toEqual(result);
    expect(SettlementResultValues.safeParse({ ...values, savingsNet: -60_000 }).success).toBe(true);
  });
  it.each(Object.keys(result))("%s は必須", (key) => {
    expect(SettlementResult.safeParse(omit(result, key)).success).toBe(false);
  });
  it("chargedCostTotal・mainRequired・fromSavingsTotal は 0 以上", () => {
    expect(SettlementResultValues.safeParse({ ...values, chargedCostTotal: -1 }).success).toBe(
      false,
    );
    expect(SettlementResultValues.safeParse({ ...values, mainRequired: -1 }).success).toBe(false);
    expect(SettlementResultValues.safeParse({ ...values, fromSavingsTotal: -1 }).success).toBe(
      false,
    );
  });
});

describe("PreviousActual", () => {
  it("定期支出の ID と前回の金額", () => {
    expect(PreviousActual.parse({ recurringCostId: 1, amount: 0 })).toEqual({
      recurringCostId: 1,
      amount: 0,
    });
    expect(PreviousActual.safeParse({ recurringCostId: 0, amount: 0 }).success).toBe(false);
    expect(PreviousActual.safeParse({ recurringCostId: 1, amount: -1 }).success).toBe(false);
  });
});
