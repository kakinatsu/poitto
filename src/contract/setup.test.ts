import { describe, expect, it } from "vitest";
import { SetUpRequest, SetUpResponse } from "./setup";

// 1 つのキーを除いたオブジェクト（必須の項目を確かめるため）
const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

const valid = {
  payday: 25,
  defaultSalary: 250_000,
  variableBudget: 50_000,
  debitOpeningBalance: 20_000,
};

describe("SetUpRequest（POST /api/setup、要件 §5.9）", () => {
  it("4 問の答えを受け付ける", () => {
    expect(SetUpRequest.parse(valid)).toEqual(valid);
  });
  it("今の残高は省略できる（変動費の月枠と同額になる。要件 §5.4）", () => {
    const { debitOpeningBalance: _, ...rest } = valid;
    expect(SetUpRequest.parse(rest)).toEqual(rest);
  });
  it.each(["payday", "defaultSalary", "variableBudget"])("%s が無いと拒む", (key) => {
    const rest = omit(valid, key);
    expect(SetUpRequest.safeParse(rest).success).toBe(false);
  });
  it.each([
    ["payday", 0],
    ["payday", 32],
    ["defaultSalary", -1],
    ["defaultSalary", 100_000_001],
    ["variableBudget", 1.5],
    ["variableBudget", "50000"],
    ["debitOpeningBalance", -1],
    ["debitOpeningBalance", 100_000_001],
    ["debitOpeningBalance", null],
  ])("%s が %j なら拒む", (key, value) => {
    expect(SetUpRequest.safeParse({ ...valid, [key]: value }).success).toBe(false);
  });
  it("0 円は受け付ける", () => {
    expect(
      SetUpRequest.safeParse({
        ...valid,
        defaultSalary: 0,
        variableBudget: 0,
        debitOpeningBalance: 0,
      }).success,
    ).toBe(true);
  });
  it("知らないキー（ほかの設定項目も）を拒む", () => {
    expect(SetUpRequest.safeParse({ ...valid, reminderOffsetDays: 3 }).success).toBe(false);
  });
});

describe("SetUpResponse", () => {
  it("設定と初回サイクルを返す", () => {
    const response = {
      settings: {
        payday: 25,
        reminderOffsetDays: 3,
        defaultSalary: 250_000,
        variableBudget: 50_000,
        dailyCapAmount: null,
        pushEnabled: false,
        externalPaymentLabel: "Suica",
        shortcutDefaultCategoryId: null,
        sweepRule: { kind: "savings_only" },
      },
      cycle: {
        id: 1,
        startedAt: "2026-12-10T03:00:00Z",
        debitOpeningBalance: 20_000,
        variableBudget: 20_000,
      },
    };
    expect(SetUpResponse.parse(response)).toEqual(response);
    expect(SetUpResponse.safeParse({ ...response, cycle: {} }).success).toBe(false);
    expect(SetUpResponse.safeParse({ ...response, settings: {} }).success).toBe(false);
  });
});
