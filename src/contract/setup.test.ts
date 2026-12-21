import { describe, expect, it } from "vitest";
import { GetFirstCycleQuery, GetFirstCycleResponse, SetUpRequest, SetUpResponse } from "./setup";

const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

const valid = {
  payday: 25,
  defaultSalary: 250_000,
  lunchDailyAmount: 600,
  otherCycleAmount: 30_000,
  firstCycleOtherAmount: 20_000,
  firstCycleLunchWeekdays: null,
  balances: {
    main: 100_000,
    debit: 20_000,
    suica: 3_000,
    paypay: 2_000,
    cash: 5_000,
    cards: [{ name: "Aカード", unpaid: 12_000 }],
  },
};

describe("SetUpRequest（POST /api/setup、要件 §5.9）", () => {
  it("6 問の答えを受け付ける", () => {
    expect(SetUpRequest.parse(valid)).toEqual(valid);
  });
  it.each(Object.keys(valid))("%s が無いと拒む", (key) => {
    expect(SetUpRequest.safeParse(omit(valid, key)).success).toBe(false);
  });
  it.each([
    ["payday", 0],
    ["payday", 32],
    ["defaultSalary", -1],
    ["defaultSalary", 100_000_001],
    ["lunchDailyAmount", -1],
    ["lunchDailyAmount", 100_000_001],
    ["otherCycleAmount", 1.5],
    ["firstCycleOtherAmount", "20000"],
    ["firstCycleLunchWeekdays", -1],
    ["firstCycleLunchWeekdays", 1.5],
    ["firstCycleLunchWeekdays", "11"],
    ["balances", {}],
  ])("%s が %j なら拒む", (key, value) => {
    expect(SetUpRequest.safeParse({ ...valid, [key]: value }).success).toBe(false);
  });
  it("0 円やカード 0 件を受け付ける", () => {
    expect(
      SetUpRequest.safeParse({
        payday: 1,
        defaultSalary: 0,
        lunchDailyAmount: 0,
        otherCycleAmount: 0,
        firstCycleOtherAmount: 0,
        firstCycleLunchWeekdays: null,
        balances: { main: 0, debit: 0, suica: 0, paypay: 0, cash: 0, cards: [] },
      }).success,
    ).toBe(true);
  });
  it("知らないキー（旧項目・他設定）を拒む", () => {
    expect(SetUpRequest.safeParse({ ...valid, variableBudget: 50_000 }).success).toBe(false);
    expect(SetUpRequest.safeParse({ ...valid, reminderOffsetDays: 3 }).success).toBe(false);
  });
});

describe("SetUpResponse", () => {
  it("設定・予算の枠・カード・初回サイクルを返す", () => {
    const response = {
      settings: {
        payday: 25,
        reminderOffsetDays: 3,
        defaultSalary: 250_000,
        pushEnabled: false,
        shortcutDefaultCategoryId: null,
        sweepRule: { kind: "savings_only" },
      },
      budgetBoxes: [
        { id: 1, kind: "weekday", name: "昼ごはん", dailyAmount: 600 },
        { id: 2, kind: "period", name: "それ以外", cycleAmount: 30_000 },
      ],
      cards: [{ id: 1, name: "Aカード", archived: false }],
      cycle: {
        id: 1,
        startedAt: "2026-12-10T03:00:00Z",
        openingNetBalance: 118_000,
        boxes: [
          { kind: "weekday", budgetBoxId: 1, dailyAmount: 600, cycleAmount: 7_200 },
          { kind: "period", budgetBoxId: 2, cycleAmount: 20_000 },
        ],
      },
    };
    expect(SetUpResponse.parse(response)).toEqual(response);
    expect(SetUpResponse.safeParse({ ...response, cycle: {} }).success).toBe(false);
    expect(SetUpResponse.safeParse({ ...response, settings: {} }).success).toBe(false);
    expect(SetUpResponse.safeParse({ ...response, budgetBoxes: [{}] }).success).toBe(false);
    expect(SetUpResponse.safeParse({ ...response, cards: [{}] }).success).toBe(false);
  });
});

describe("GetFirstCycleQuery（GET /api/setup/first-cycle）", () => {
  it.each([
    ["1", 1],
    ["25", 25],
    ["31", 31],
  ])("給料日 %s を数にする", (payday, expected) => {
    expect(GetFirstCycleQuery.parse({ payday })).toEqual({ payday: expected });
  });

  it.each([
    {},
    { payday: "" },
    { payday: "0" },
    { payday: "32" },
    { payday: "01" },
    { payday: "1e1" },
    { payday: " 5" },
    { payday: "2.5" },
    { payday: "25", today: "2026-12-10" },
  ])("不正な指定 %j を拒む", (query) => {
    expect(GetFirstCycleQuery.safeParse(query).success).toBe(false);
  });
});

describe("GetFirstCycleResponse", () => {
  const response = {
    today: "2026-12-10",
    settlementTargetDate: "2026-12-28",
    days: 18,
    weekdays: 12,
  };

  it("今日・目安日・日数を受け付ける", () => {
    expect(GetFirstCycleResponse.parse(response)).toEqual(response);
  });

  it.each([
    { ...response, today: "2026-02-30" },
    { ...response, settlementTargetDate: "2026/12/28" },
    { ...response, days: 0 },
    { ...response, days: 1.5 },
    { ...response, weekdays: -1 },
    { ...response, weekdays: undefined },
    { ...response, extra: 1 },
  ])("不正な応答 %j を拒む", (value) => {
    expect(GetFirstCycleResponse.safeParse(value).success).toBe(false);
  });
});
