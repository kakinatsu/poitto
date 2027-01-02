import { describe, expect, it } from "vitest";
import { DashboardBox, GetDashboardResponse, WeekdayToday } from "./dashboard";

const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

const weekdayBox = {
  kind: "weekday",
  budgetBoxId: 1,
  name: "昼ごはん",
  dailyAmount: 600,
  cycleAmount: 12_600,
  today: { kind: "weekday", remaining: 100 },
  carriedOver: 0,
  overflowToday: null,
};

const periodBox = {
  kind: "period",
  budgetBoxId: 2,
  name: "それ以外",
  cycleAmount: 30_000,
  weekAllowance: 7_500,
  weekAllowanceChange: -500,
  weekRemaining: -500,
  cycleRemaining: 22_000,
  overflowReceived: 0,
  dailyGuide: 1_000,
};

const dashboard = {
  cycleId: 1,
  today: "2026-12-07",
  cycleStartedOn: "2026-11-27",
  settlementTargetDate: "2026-12-28",
  boxes: [weekdayBox, periodBox],
  fromSavingsTotal: 0,
  settlementDue: false,
};

describe("WeekdayToday・DashboardBox", () => {
  it("平日型の今日は weekday か not_weekday", () => {
    expect(WeekdayToday.parse({ kind: "weekday", remaining: 0 })).toEqual({
      kind: "weekday",
      remaining: 0,
    });
    expect(WeekdayToday.safeParse({ kind: "weekday", remaining: -1 }).success).toBe(false);
    expect(WeekdayToday.parse({ kind: "not_weekday" })).toEqual({ kind: "not_weekday" });
    expect(WeekdayToday.safeParse({ kind: "not_weekday", remaining: 0 }).success).toBe(false);
  });
  it("平日型・期間型の項目を検証する", () => {
    expect(DashboardBox.parse(weekdayBox)).toEqual(weekdayBox);
    expect(DashboardBox.parse(periodBox)).toEqual(periodBox);
    expect(DashboardBox.safeParse({ ...weekdayBox, today: {} }).success).toBe(false);
    expect(DashboardBox.safeParse({ ...periodBox, weekAllowance: undefined }).success).toBe(false);
    expect(DashboardBox.safeParse({ ...weekdayBox, weekAllowance: 0 }).success).toBe(false);
    // 増減は、目安日を過ぎた週だけ null になる。整数の円に限る
    expect(DashboardBox.safeParse({ ...periodBox, weekAllowanceChange: null }).success).toBe(true);
    expect(DashboardBox.safeParse({ ...periodBox, weekAllowanceChange: undefined }).success).toBe(
      false,
    );
    expect(DashboardBox.safeParse({ ...periodBox, weekAllowanceChange: 0.5 }).success).toBe(false);
  });
  it("平日型の貯めた分は 0 以上。今日の超過は、引いた枠の名前と 1 以上の額か null", () => {
    const overflowToday = { fromBoxName: "それ以外", amount: 1 };
    expect(DashboardBox.parse({ ...weekdayBox, overflowToday })).toEqual({
      ...weekdayBox,
      overflowToday,
    });
    for (const bad of [
      { carriedOver: -1 },
      { overflowToday: { ...overflowToday, amount: 0 } },
      { overflowToday: { ...overflowToday, x: 1 } },
      { overflowToday: {} },
    ]) {
      expect(DashboardBox.safeParse({ ...weekdayBox, ...bad }).success).toBe(false);
    }
  });
  it("期間型の、引いた超過と 1日の目安は 0 以上。1日の目安は null でもよい", () => {
    const ok = { ...periodBox, overflowReceived: 0, dailyGuide: null };
    expect(DashboardBox.parse(ok)).toEqual(ok);
    expect(DashboardBox.safeParse({ ...periodBox, dailyGuide: 0 }).success).toBe(true);
    expect(DashboardBox.safeParse({ ...periodBox, dailyGuide: -1 }).success).toBe(false);
    expect(DashboardBox.safeParse({ ...periodBox, overflowReceived: -1 }).success).toBe(false);
  });
});

describe("GetDashboardResponse（GET /api/dashboard）", () => {
  it("サイクルの枠と精算目安状態を返す", () => {
    expect(GetDashboardResponse.parse(dashboard)).toEqual(dashboard);
    expect(GetDashboardResponse.safeParse({ ...dashboard, settlementDue: true }).success).toBe(
      true,
    );
  });
  it.each(Object.keys(dashboard))("%s は必須", (key) => {
    expect(GetDashboardResponse.safeParse(omit(dashboard, key)).success).toBe(false);
  });
  it("不正な箱や知らないキーを拒む", () => {
    expect(GetDashboardResponse.safeParse({ ...dashboard, boxes: [{}] }).success).toBe(false);
    expect(GetDashboardResponse.safeParse({ ...dashboard, x: 1 }).success).toBe(false);
  });
});
