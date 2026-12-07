import { describe, expect, it } from "vitest";
import {
  COST_LINES_MAX,
  ConfirmedCostLine,
  CostLine,
  CostLineInput,
  CostLineSource,
  RecurringCostAmountInput,
} from "./cost-line";

// 1 つのキーを除いたオブジェクト（必須の項目を確かめるため）
const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

const fromMaster = {
  kind: "recurring_cost",
  recurringCostId: 1,
  ruleKind: "variable",
  costGroup: "living",
};

describe("CostLineSource（行の出どころ）", () => {
  it("定期支出・臨時固定費・使い始める前の利用分", () => {
    expect(CostLineSource.parse(fromMaster)).toEqual(fromMaster);
    expect(CostLineSource.parse({ kind: "adhoc" })).toEqual({ kind: "adhoc" });
    expect(CostLineSource.parse({ kind: "pre_start" })).toEqual({ kind: "pre_start" });
  });
  it("定期支出の行は ID・発生パターン・区分が必須で、ほかの行には無い（schema §5.2 の CHECK）", () => {
    for (const key of ["recurringCostId", "ruleKind", "costGroup"]) {
      const rest = omit(fromMaster, key);
      expect(CostLineSource.safeParse(rest).success).toBe(false);
    }
    expect(CostLineSource.safeParse({ kind: "adhoc", recurringCostId: 1 }).success).toBe(false);
    expect(CostLineSource.safeParse({ kind: "pre_start", costGroup: "living" }).success).toBe(
      false,
    );
    expect(CostLineSource.safeParse({ kind: "other" }).success).toBe(false);
  });
});

describe("CostLine（下書きの行）", () => {
  it("確定した行は金額と edited を持つ", () => {
    const line = {
      state: "confirmed",
      source: { kind: "adhoc" },
      name: "更新の不足分",
      amount: 0,
      edited: true,
    };
    expect(CostLine.parse(line)).toEqual(line);
    expect(CostLine.safeParse({ ...line, amount: null }).success).toBe(false);
    expect(CostLine.safeParse({ ...line, edited: undefined }).success).toBe(false);
    expect(CostLine.safeParse({ ...line, amount: 100_000_001 }).success).toBe(false);
  });
  it("未確定の行は金額を持たない", () => {
    const line = { state: "unconfirmed", source: fromMaster, name: "電気代" };
    expect(CostLine.parse(line)).toEqual(line);
    expect(CostLine.safeParse({ ...line, amount: 0 }).success).toBe(false);
    expect(
      CostLine.safeParse({ state: "unconfirmed", source: { kind: "pre_start" }, name: "前" })
        .success,
    ).toBe(true);
  });
  it.each(["fixed", "annual_reserve", "occasional"])(
    "未確定になれるのは毎月変動と pre_start だけ（%s の行は未確定にならない）",
    (ruleKind) => {
      expect(
        CostLine.safeParse({
          state: "unconfirmed",
          source: { ...fromMaster, ruleKind },
          name: "x",
        }).success,
      ).toBe(false);
    },
  );
  it("未確定の臨時固定費は無い（追加するときに金額が必須。schema §5.2）", () => {
    expect(
      CostLine.safeParse({ state: "unconfirmed", source: { kind: "adhoc" }, name: "x" }).success,
    ).toBe(false);
  });
  it("未確定の定期支出の行も、ID と区分が必須", () => {
    expect(
      CostLine.safeParse({
        state: "unconfirmed",
        source: { kind: "recurring_cost", ruleKind: "variable" },
        name: "x",
      }).success,
    ).toBe(false);
  });
});

describe("ConfirmedCostLine（完了した精算の行）", () => {
  it("出どころ・名前・金額を持つ", () => {
    const line = { source: { kind: "pre_start" }, name: "使い始める前の利用分", amount: 12_000 };
    expect(ConfirmedCostLine.parse(line)).toEqual(line);
    expect(ConfirmedCostLine.safeParse({ ...line, amount: null }).success).toBe(false);
    expect(ConfirmedCostLine.safeParse({ ...line, edited: false }).success).toBe(false);
  });
});

describe("RecurringCostAmountInput（定期支出の行の金額の入れ方）", () => {
  it("マスタの額に従うか、手で入れた額で確定するか", () => {
    expect(RecurringCostAmountInput.parse({ entry: "master" })).toEqual({ entry: "master" });
    expect(RecurringCostAmountInput.parse({ entry: "manual", value: 1_000 })).toEqual({
      entry: "manual",
      value: 1_000,
    });
  });
  it("マスタに従うときは額を送らない。手入力は額が必須", () => {
    expect(RecurringCostAmountInput.safeParse({ entry: "master", value: 1_000 }).success).toBe(
      false,
    );
    expect(RecurringCostAmountInput.safeParse({ entry: "manual" }).success).toBe(false);
    expect(RecurringCostAmountInput.safeParse({ entry: "manual", value: null }).success).toBe(
      false,
    );
    expect(RecurringCostAmountInput.safeParse({ entry: "auto" }).success).toBe(false);
  });
  it("手入力の額は 0〜1億円", () => {
    const manual = (value: number) =>
      RecurringCostAmountInput.safeParse({ entry: "manual", value }).success;
    expect(manual(0)).toBe(true);
    expect(manual(100_000_000)).toBe(true);
    expect(manual(-1)).toBe(false);
    expect(manual(100_000_001)).toBe(false);
    expect(manual(0.5)).toBe(false);
  });
});

describe("CostLineInput（ステップ 2 の要求の 1 行）", () => {
  it("既定額 1,000 円のまま送った行と、1,000 円を手で入れた行は、別の要求になる（schema §5.2 の edited）", () => {
    const keep = CostLineInput.parse({
      kind: "recurring_cost",
      recurringCostId: 1,
      amount: { entry: "master" },
    });
    const typed = CostLineInput.parse({
      kind: "recurring_cost",
      recurringCostId: 1,
      amount: { entry: "manual", value: 1_000 },
    });
    expect(keep).toEqual({
      kind: "recurring_cost",
      recurringCostId: 1,
      amount: { entry: "master" },
    });
    expect(typed).toEqual({
      kind: "recurring_cost",
      recurringCostId: 1,
      amount: { entry: "manual", value: 1_000 },
    });
    expect(keep).not.toEqual(typed);
  });
  it("定期支出の行は、金額を数で直接送れない（入れ方を必ず示す）", () => {
    for (const amount of [1_000, null, undefined]) {
      expect(
        CostLineInput.safeParse({ kind: "recurring_cost", recurringCostId: 1, amount }).success,
      ).toBe(false);
    }
    expect(
      CostLineInput.safeParse({ kind: "recurring_cost", amount: { entry: "master" } }).success,
    ).toBe(false);
  });
  it("pre_start の行は 0 円（なし）を含めて入力でき、null は未回答", () => {
    expect(CostLineInput.parse({ kind: "pre_start", amount: 0 })).toEqual({
      kind: "pre_start",
      amount: 0,
    });
    expect(CostLineInput.safeParse({ kind: "pre_start", amount: null }).success).toBe(true);
    expect(
      CostLineInput.safeParse({ kind: "pre_start", amount: { entry: "master" } }).success,
    ).toBe(false);
  });
  it("臨時固定費は名前と金額が必須", () => {
    expect(CostLineInput.parse({ kind: "adhoc", name: " 更新の不足分 ", amount: 300 })).toEqual({
      kind: "adhoc",
      name: "更新の不足分",
      amount: 300,
    });
    expect(CostLineInput.safeParse({ kind: "adhoc", name: "x", amount: null }).success).toBe(false);
    expect(CostLineInput.safeParse({ kind: "adhoc", amount: 1 }).success).toBe(false);
    expect(CostLineInput.safeParse({ kind: "adhoc", name: "", amount: 1 }).success).toBe(false);
  });
  it("pre_start と臨時固定費の金額は 0〜1億円", () => {
    for (const line of [{ kind: "pre_start" }, { kind: "adhoc", name: "x" }]) {
      expect(CostLineInput.safeParse({ ...line, amount: 100_000_000 }).success).toBe(true);
      expect(CostLineInput.safeParse({ ...line, amount: 100_000_001 }).success).toBe(false);
      expect(CostLineInput.safeParse({ ...line, amount: -1 }).success).toBe(false);
      expect(CostLineInput.safeParse({ ...line, amount: 1.5 }).success).toBe(false);
    }
  });
  it("行の上限の数", () => {
    expect(COST_LINES_MAX).toBe(200);
  });
});
