import { describe, expect, it } from "vitest";
import {
  BudgetLeftover,
  CheckTransferParams,
  CheckTransferRequest,
  CheckTransferResponse,
  CompletedSettlement,
  CompleteSettlementResponse,
  ListSettlementsResponse,
  SettlementTransfer,
  UndoLastSettlementRequest,
  UndoLastSettlementResponse,
} from "./settlement";

const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

const settlement = {
  id: 5,
  cycleId: 3,
  startedAt: "2026-11-27T00:00:00Z",
  completedAt: "2026-12-27T12:00:00Z",
  payMonth: { year: 2026, month: 12 },
  input: {
    salary: 250_000,
    extraIncome: 0,
    extraIncomeMemo: null,
    costLines: [{ source: { kind: "adhoc" }, name: "臨時の支出", amount: 12_000 }],
    balances: {
      main: 100_000,
      debit: 20_000,
      suica: 3_000,
      paypay: 2_000,
      cash: 5_000,
      cards: [{ cardId: 1, name: "Aカード", unpaid: 12_000 }],
    },
    nextVariableBudget: 50_000,
  },
  result: {
    netBalance: 118_000,
    unreflectedCostTotal: 0,
    chargedCostTotal: 60_000,
    previousOutflow: 20_000,
    expectedNetBalance: 119_000,
    unrecordedAmount: 1_000,
    fromSavingsTotal: 0,
    flowSweep: -6_200,
    mainRequired: 30_000,
    totalSweep: -6_200,
    debitRefill: 48_000,
    mainRemaining: 48_000,
    sweepReduction: 0,
    savingsNet: -6_200,
    allocation: { kind: "deficit", shortfall: 6_200 },
  },
  budgetLeftover: {
    boxes: [
      { budgetBoxId: 1, name: "昼ごはん", leftover: 2_200 },
      { budgetBoxId: 2, name: "それ以外", leftover: 3_500 },
    ],
    unrecorded: -1_200,
    total: 4_500,
  },
  transfers: [
    { id: 1, kind: "debit_refill", amount: 48_000, checkedAt: null },
    { id: 2, kind: "savings_withdrawal", amount: 6_200, checkedAt: "2026-12-27T12:05:00Z" },
  ],
};

describe("SettlementTransfer（振替チェックリストの 1 行）", () => {
  it.each(["debit_refill", "debit_return", "savings", "savings_withdrawal"])(
    "%s は ID・金額・実行した時刻を持つ",
    (kind) => {
      const row = { id: 1, kind, amount: 1, checkedAt: null };
      expect(SettlementTransfer.parse(row)).toEqual(row);
      expect(SettlementTransfer.safeParse({ ...row, amount: 0 }).success).toBe(false);
      expect(SettlementTransfer.safeParse({ ...row, id: undefined }).success).toBe(false);
      expect(SettlementTransfer.safeParse({ ...row, checkedAt: undefined }).success).toBe(false);
      expect(SettlementTransfer.safeParse({ ...row, label: "x" }).success).toBe(false);
    },
  );
  it("追加返済は返済先の名称を持つ", () => {
    const row = {
      id: 1,
      kind: "extra_repayment",
      label: "借入",
      amount: 1,
      checkedAt: "2026-12-27T12:05:00Z",
    };
    expect(SettlementTransfer.parse(row)).toEqual(row);
    expect(SettlementTransfer.safeParse({ ...row, label: undefined }).success).toBe(false);
    expect(SettlementTransfer.safeParse({ ...row, id: undefined }).success).toBe(false);
    expect(SettlementTransfer.safeParse({ ...row, amount: 0 }).success).toBe(false);
    expect(SettlementTransfer.safeParse({ ...row, checkedAt: undefined }).success).toBe(false);
  });
});

describe("CompletedSettlement（完了した精算）", () => {
  it.each([CompletedSettlement, CompleteSettlementResponse])("入力・結果・振替を持つ", (schema) => {
    expect(schema.parse(settlement)).toEqual(settlement);
  });
  it("1900 年 1 月給料日より前の完了日では payMonth を null にできる", () => {
    expect(CompletedSettlement.safeParse({ ...settlement, payMonth: null }).success).toBe(true);
  });
  it.each(Object.keys(settlement))("%s は必須", (key) => {
    const rest = omit(settlement, key);
    expect(CompletedSettlement.safeParse(rest).success).toBe(false);
  });
  it.each(["input", "result"])("%s の中身も確かめる", (key) => {
    expect(CompletedSettlement.safeParse({ ...settlement, [key]: {} }).success).toBe(false);
  });
  it("一覧", () => {
    expect(
      ListSettlementsResponse.parse({ settlements: [settlement], fromSavingsTotal: 10_000 }),
    ).toEqual({
      settlements: [settlement],
      fromSavingsTotal: 10_000,
    });
    expect(
      ListSettlementsResponse.safeParse({ settlements: [{}], fromSavingsTotal: 0 }).success,
    ).toBe(false);
    expect(ListSettlementsResponse.safeParse({ settlements: [settlement] }).success).toBe(false);
    expect(
      ListSettlementsResponse.safeParse({ settlements: [settlement], fromSavingsTotal: -1 })
        .success,
    ).toBe(false);
  });
});

describe("取り消し・振替チェック", () => {
  it("UndoLastSettlementRequest は空オブジェクト、応答は下書き", () => {
    expect(UndoLastSettlementRequest.parse({})).toEqual({});
    expect(UndoLastSettlementRequest.safeParse({ x: 1 }).success).toBe(false);
    expect(UndoLastSettlementResponse.safeParse({}).success).toBe(false);
  });
  it("CheckTransferParams・Request・Response", () => {
    expect(CheckTransferParams.parse({ id: "5", transferId: "2" })).toEqual({
      id: 5,
      transferId: 2,
    });
    expect(CheckTransferRequest.parse({ checked: true })).toEqual({ checked: true });
    expect(CheckTransferRequest.safeParse({ checked: 1 }).success).toBe(false);
    expect(
      CheckTransferResponse.parse({ id: 1, kind: "savings", amount: 100, checkedAt: null }),
    ).toEqual({ id: 1, kind: "savings", amount: 100, checkedAt: null });
  });
});

describe("BudgetLeftover（予算の余り）", () => {
  const leftover = settlement.budgetLeftover;
  it("余り・超過のどちらの符号も受け付け、欠けた値と小数を拒む", () => {
    const over = { ...leftover, unrecorded: 500, total: -2_300 };
    expect(BudgetLeftover.parse(over)).toEqual(over);
    for (const key of ["boxes", "unrecorded", "total"]) {
      expect(BudgetLeftover.safeParse(omit(leftover, key)).success).toBe(false);
    }
    expect(BudgetLeftover.safeParse({ ...leftover, total: 0.5 }).success).toBe(false);
    expect(BudgetLeftover.safeParse({ ...leftover, extra: 1 }).success).toBe(false);
    expect(BudgetLeftover.safeParse({ ...leftover, boxes: [{}] }).success).toBe(false);
    expect(
      BudgetLeftover.safeParse({
        ...leftover,
        boxes: [{ budgetBoxId: 1, name: "昼ごはん", leftover: -1, extra: 1 }],
      }).success,
    ).toBe(false);
  });
});
