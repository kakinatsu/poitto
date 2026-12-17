import { describe, expect, it } from "vitest";
import { GetSettingsResponse, SweepRule, UpdateSettingsRequest } from "./settings";

const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

const valid = {
  payday: 25,
  reminderOffsetDays: 3,
  defaultSalary: 250_000,
  pushEnabled: false,
  shortcutDefaultCategoryId: 1,
  sweepRule: { kind: "savings_only" },
};

describe("SweepRule（配分ルール）", () => {
  it("3 つの種類を受け付ける", () => {
    expect(SweepRule.parse({ kind: "savings_only" })).toEqual({ kind: "savings_only" });
    expect(SweepRule.parse({ kind: "fixed", label: " 借入 ", amount: 10_000 })).toEqual({
      kind: "fixed",
      label: "借入",
      amount: 10_000,
    });
    expect(SweepRule.parse({ kind: "ratio", label: "借入", ratioBp: 3_000 })).toEqual({
      kind: "ratio",
      label: "借入",
      ratioBp: 3_000,
    });
  });
  it("種類ごとの必須の項目が無いと拒む（schema §3.1 の表全体の CHECK と同じ）", () => {
    expect(SweepRule.safeParse({ kind: "fixed", label: "借入" }).success).toBe(false);
    expect(SweepRule.safeParse({ kind: "fixed", amount: 1 }).success).toBe(false);
    expect(SweepRule.safeParse({ kind: "ratio", label: "借入" }).success).toBe(false);
    expect(SweepRule.safeParse({ kind: "ratio", ratioBp: 1 }).success).toBe(false);
  });
  it("ほかの種類の項目を混ぜると拒む", () => {
    expect(SweepRule.safeParse({ kind: "savings_only", label: "借入" }).success).toBe(false);
    expect(
      SweepRule.safeParse({ kind: "fixed", label: "借入", amount: 1, ratioBp: 1 }).success,
    ).toBe(false);
    expect(
      SweepRule.safeParse({ kind: "ratio", label: "借入", ratioBp: 1, amount: 1 }).success,
    ).toBe(false);
  });
  it("固定額は 1〜1億円、比率は 0〜10000", () => {
    const fixed = (amount: number) =>
      SweepRule.safeParse({ kind: "fixed", label: "借入", amount }).success;
    expect(fixed(1)).toBe(true);
    expect(fixed(0)).toBe(false);
    expect(fixed(100_000_001)).toBe(false);
    const ratio = (ratioBp: number) =>
      SweepRule.safeParse({ kind: "ratio", label: "借入", ratioBp }).success;
    expect(ratio(0)).toBe(true);
    expect(ratio(10_000)).toBe(true);
    expect(ratio(-1)).toBe(false);
    expect(ratio(10_001)).toBe(false);
    expect(ratio(0.5)).toBe(false);
  });
  it("返済先の名称は空にできない", () => {
    expect(SweepRule.safeParse({ kind: "fixed", label: " ", amount: 1 }).success).toBe(false);
    expect(SweepRule.safeParse({ kind: "ratio", label: "", ratioBp: 1 }).success).toBe(false);
  });
  it("知らない種類を拒む", () => {
    expect(SweepRule.safeParse({ kind: "all" }).success).toBe(false);
  });
});

describe("UpdateSettingsRequest・GetSettingsResponse（PUT・GET /api/settings）", () => {
  it.each([UpdateSettingsRequest, GetSettingsResponse])("正しい設定を受け付ける", (schema) => {
    expect(schema.parse(valid)).toEqual(valid);
  });
  it("ショートカット既定カテゴリは null にできる", () => {
    const parsed = UpdateSettingsRequest.parse({ ...valid, shortcutDefaultCategoryId: null });
    expect(parsed.shortcutDefaultCategoryId).toBeNull();
  });
  it.each(Object.keys(valid))("%s が無いと拒む（部分更新はしない）", (key) => {
    const rest = omit(valid, key);
    expect(UpdateSettingsRequest.safeParse(rest).success).toBe(false);
  });
  it("知らないキーや消した旧項目を拒む", () => {
    expect(UpdateSettingsRequest.safeParse({ ...valid, paydy: 25 }).success).toBe(false);
    expect(UpdateSettingsRequest.safeParse({ ...valid, variableBudget: 50_000 }).success).toBe(
      false,
    );
    expect(UpdateSettingsRequest.safeParse({ ...valid, dailyCapAmount: null }).success).toBe(false);
    expect(
      UpdateSettingsRequest.safeParse({ ...valid, externalPaymentLabel: "Suica" }).success,
    ).toBe(false);
  });
  it.each([
    ["payday", 0],
    ["payday", 32],
    ["reminderOffsetDays", 28],
    ["defaultSalary", -1],
    ["defaultSalary", 100_000_001],
    ["pushEnabled", 0],
    ["shortcutDefaultCategoryId", 0],
    ["sweepRule", {}],
  ])("%s が %j なら拒む", (key, value) => {
    expect(UpdateSettingsRequest.safeParse({ ...valid, [key]: value }).success).toBe(false);
  });
});
