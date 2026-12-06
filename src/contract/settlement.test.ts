import { describe, expect, it } from "vitest";
import {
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

// 1 つのキーを除いたオブジェクト（必須の項目を確かめるため）
const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

const settlement = {
  id: 5,
  cycleId: 3,
  completedAt: "2026-12-27T12:00:00Z",
  input: {
    salary: 250_000,
    extraIncome: 0,
    extraIncomeMemo: null,
    costLines: [{ source: { kind: "pre_start" }, name: "使い始める前の利用分", amount: 12_000 }],
    debitActualBalance: 2_000,
    external: { recordedTotal: 8_000, actual: 8_200 },
    nextVariableBudget: 50_000,
  },
  result: {
    debitSpent: 18_000,
    unrecordedAmount: 3_000,
    mainSurplus: 0,
    variableSurplus: -6_200,
    totalSweep: -6_200,
    debitRefill: 48_000,
    allocation: { kind: "deficit", shortfall: 6_200 },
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
  it.each(Object.keys(settlement))("%s は必須", (key) => {
    const rest = omit(settlement, key);
    expect(CompletedSettlement.safeParse(rest).success).toBe(false);
  });
  it.each(["input", "result"])("%s の中身も確かめる", (key) => {
    expect(CompletedSettlement.safeParse({ ...settlement, [key]: {} }).success).toBe(false);
  });
  it("外部払いは確認した合計と実績の組", () => {
    expect(
      CompletedSettlement.safeParse({
        ...settlement,
        input: { ...settlement.input, external: { actual: 8_200 } },
      }).success,
    ).toBe(false);
  });
  it("一覧", () => {
    expect(ListSettlementsResponse.parse({ settlements: [settlement] })).toEqual({
      settlements: [settlement],
    });
    expect(ListSettlementsResponse.safeParse({ settlements: [{}] }).success).toBe(false);
  });
});

describe("取り消しと振替のチェック", () => {
  it("取り消しは空の本文で、応答は下書きの形", () => {
    expect(UndoLastSettlementRequest.parse({})).toEqual({});
    expect(UndoLastSettlementRequest.safeParse({ id: 1 }).success).toBe(false);
    expect(UndoLastSettlementResponse.safeParse({}).success).toBe(false);
  });
  it("パスの 2 つの ID を数値にする", () => {
    expect(CheckTransferParams.parse({ id: "5", transferId: "2" })).toEqual({
      id: 5,
      transferId: 2,
    });
    expect(CheckTransferParams.safeParse({ id: "5" }).success).toBe(false);
    expect(CheckTransferParams.safeParse({ id: "x", transferId: "2" }).success).toBe(false);
  });
  it("実行済みにするか戻すかを真偽値で送る", () => {
    expect(CheckTransferRequest.parse({ checked: true })).toEqual({ checked: true });
    expect(CheckTransferRequest.safeParse({ checked: "true" }).success).toBe(false);
    expect(CheckTransferRequest.safeParse({}).success).toBe(false);
    expect(CheckTransferResponse.safeParse(settlement.transfers[0]).success).toBe(true);
  });
});
