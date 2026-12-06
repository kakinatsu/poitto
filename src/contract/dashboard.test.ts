import { describe, expect, it } from "vitest";
import { GetDashboardResponse, Pace } from "./dashboard";

// 1 つのキーを除いたオブジェクト（必須の項目を確かめるため）
const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

const dashboard = {
  today: "2026-12-07",
  cycleStartedOn: "2026-11-27",
  settlementTargetDate: "2026-12-28",
  spendableRemaining: 30_000,
  debitTheoreticalBalance: -500,
  external: { label: "Suica", total: 8_000 },
  categoryRemaining: [{ categoryId: 1, cycleLimit: 10_000, remaining: -200, over: true }],
  dailyCap: { amount: 1_000, todayRemaining: 400, weekRemaining: -1_000 },
  pace: { kind: "on_track", daysLeft: 21, perDay: 1_428 },
};

describe("Pace", () => {
  it("目安日の前は残り日数と 1 日あたりの額を持つ", () => {
    expect(Pace.parse({ kind: "on_track", daysLeft: 1, perDay: -10 })).toEqual({
      kind: "on_track",
      daysLeft: 1,
      perDay: -10,
    });
    expect(Pace.safeParse({ kind: "on_track", daysLeft: 0, perDay: 1 }).success).toBe(false);
    expect(Pace.safeParse({ kind: "on_track", perDay: 1 }).success).toBe(false);
  });
  it("目安日の当日・超過は残り日数を持たない", () => {
    expect(Pace.parse({ kind: "settlement_due", perDay: 30_000 })).toEqual({
      kind: "settlement_due",
      perDay: 30_000,
    });
    expect(Pace.safeParse({ kind: "settlement_due", daysLeft: 1, perDay: 1 }).success).toBe(false);
  });
});

describe("GetDashboardResponse（GET /api/dashboard）", () => {
  it("要件 §5.1 の 3 層を返す", () => {
    expect(GetDashboardResponse.parse(dashboard)).toEqual(dashboard);
  });
  it("1日キャップなしは null", () => {
    expect(GetDashboardResponse.safeParse({ ...dashboard, dailyCap: null }).success).toBe(true);
  });
  it.each(Object.keys(dashboard))("%s は必須", (key) => {
    const rest = omit(dashboard, key);
    expect(GetDashboardResponse.safeParse(rest).success).toBe(false);
  });
  it("入れ子の形も確かめる", () => {
    expect(GetDashboardResponse.safeParse({ ...dashboard, external: {} }).success).toBe(false);
    expect(GetDashboardResponse.safeParse({ ...dashboard, dailyCap: {} }).success).toBe(false);
    expect(
      GetDashboardResponse.safeParse({ ...dashboard, categoryRemaining: [{ categoryId: 1 }] })
        .success,
    ).toBe(false);
  });
});
