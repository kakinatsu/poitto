import { beforeAll, describe, expect, it } from "vitest";
import { ListBudgetBoxesResponse } from "../../src/contract/budget-box";
import { ListCardsResponse } from "../../src/contract/card";
import { GetDashboardResponse } from "../../src/contract/dashboard";
import { ErrorResponse } from "../../src/contract/error";
import { ListRecurringCostsResponse } from "../../src/contract/recurring-cost";
import { GetSettingsResponse, type UpdateSettingsRequest } from "../../src/contract/settings";
import { useFreshDatabase } from "../integration/deps";
import { accessToken, createKey, type TestKey } from "./access-token";
import { buildApp, caller } from "./app";

useFreshDatabase();

let key: TestKey;
let token: string;
beforeAll(async () => {
  key = await createKey("master");
  token = await accessToken(key);
});

const settings = {
  payday: 25,
  reminderOffsetDays: 3,
  defaultSalary: 250_000,
  pushEnabled: false,
  shortcutDefaultCategoryId: null,
  sweepRule: { kind: "savings_only" },
} satisfies UpdateSettingsRequest;
const recurring = "/api/recurring-costs";
const settingPath = "/api/settings";
const category = {
  id: null,
  name: "食費",
  budgetBoxId: 2,
  archived: false,
};
const fixed = {
  id: null,
  name: "家賃",
  costGroup: "living",
  chargeDay: 25,
  archived: false,
  kind: "fixed",
  amount: 70_000,
};
const annual = {
  id: null,
  name: "年払い",
  costGroup: "subscription",
  chargeDay: 25,
  archived: false,
  kind: "annual_reserve",
  chargeAmount: 13,
  intervalMonths: 12,
  renewalMonth: 6,
  renewalYear: null,
};
const variable = {
  id: null,
  name: "電気代",
  costGroup: "living",
  chargeDay: 25,
  archived: false,
  kind: "variable",
  referenceAmount: 8_000,
};
const occasional = {
  id: null,
  name: "水道代",
  costGroup: "living",
  chargeDay: 25,
  archived: false,
  kind: "occasional",
  referenceAmount: null,
};

const start = async () => {
  const { app } = buildApp(key);
  const call = caller(app, token);
  const result = await call("POST", "/api/setup", {
    defaultSalary: 250_000,
    payday: 25,
    lunchDailyAmount: 600,
    otherCycleAmount: 50_000,
    firstCycleOtherAmount: 20_000,
    balances: {
      main: 100_000,
      debit: 20_000,
      suica: 0,
      paypay: 0,
      cash: 0,
      cards: [{ name: "Aカード", unpaid: 0 }],
    },
  });
  expect(result.status).toBe(201);
  return call;
};

describe("定期支出・枠・カード・設定の HTTP API", () => {
  it("Access が必要。認証済みでも、初回セットアップ前は GET/PUT とも 409", async () => {
    const { app } = buildApp(key);
    const signedIn = caller(app, token);
    for (const [path, body] of [
      [recurring, { recurringCosts: [] }],
      [settingPath, settings],
      ["/api/budget-boxes", { budgetBoxes: [] }],
      ["/api/cards", { cards: [] }],
    ] as const) {
      for (const [method, request] of [
        ["GET", undefined],
        ["PUT", body],
      ] as const) {
        const denied = await caller(app, "")(method, path, request);
        expect(denied.status).toBe(401);
        expect(await signedIn(method, path, request)).toEqual({
          status: 409,
          body: { error: { type: "NotSetUp" } },
        });
      }
    }
  });

  it("4 種を保存して読み直し、並べ替え、アーカイブ、アーカイブの取り消しができる", async () => {
    const call = await start();
    expect(await call("GET", recurring)).toEqual({
      status: 200,
      body: { today: "2026-12-10", recurringCosts: [] },
    });
    expect(await call("PUT", recurring, { recurringCosts: [] })).toEqual({
      status: 200,
      body: { today: "2026-12-10", recurringCosts: [] },
    });
    const saved = await call("PUT", recurring, {
      recurringCosts: [fixed, annual, variable, occasional],
    });
    const expected = [
      { ...fixed, id: 1 },
      {
        ...annual,
        id: 2,
        installment: 2,
        nextChargeMonth: { year: 2027, month: 6 },
        nextChargeDate: "2027-06-25",
      },
      { ...variable, id: 3 },
      { ...occasional, id: 4 },
    ];
    expect(saved.status).toBe(200);
    expect(ListRecurringCostsResponse.parse(saved.body)).toEqual({
      today: "2026-12-10",
      recurringCosts: expected,
    });
    expect(await call("GET", recurring)).toEqual(saved);
    expect(
      (
        await call("PUT", recurring, {
          recurringCosts: [
            { ...variable, id: 3 },
            { ...occasional, id: 4 },
            { ...fixed, id: 1, archived: true },
            { ...annual, id: 2 },
          ],
        })
      ).status,
    ).toBe(200);
    const omitted = await call("PUT", recurring, {
      recurringCosts: [
        { ...annual, id: 2 },
        { ...variable, id: 3 },
        { ...occasional, id: 4 },
      ],
    });
    expect(ListRecurringCostsResponse.parse(omitted.body).recurringCosts).toEqual([
      expected[1],
      expected[2],
      { ...fixed, id: 1, archived: true },
      expected[3],
    ]);
    const restored = await call("PUT", recurring, {
      recurringCosts: [
        { ...fixed, id: 1 },
        { ...annual, id: 2 },
        { ...variable, id: 3 },
        { ...occasional, id: 4 },
      ],
    });
    expect(restored).toEqual(saved);
  });

  it("間隔が 12 の約数でないときの年なし、および範囲外の間隔を API が 400 で拒む", async () => {
    const call = await start();
    for (const invalid of [
      { ...annual, intervalMonths: 5, renewalYear: null },
      { ...annual, intervalMonths: 24, renewalYear: null },
      { ...annual, intervalMonths: 1, renewalYear: null },
      { ...annual, intervalMonths: 61, renewalYear: 2027 },
    ]) {
      const response = await call("PUT", recurring, { recurringCosts: [invalid] });
      expect(response.status).toBe(400);
      expect(ErrorResponse.parse(response.body).error.type).toBe("InvalidRequest");
    }
    expect(await call("GET", recurring)).toEqual({
      status: 200,
      body: { today: "2026-12-10", recurringCosts: [] },
    });
  });

  it("応答の nextChargeMonth を基準年月として保存し直しても引き落とし月が変わらない", async () => {
    const call = await start();
    const initial = await call("PUT", recurring, {
      recurringCosts: [
        {
          ...annual,
          name: "2か月ごと",
          chargeAmount: 10_000,
          intervalMonths: 2,
          renewalMonth: 1,
          renewalYear: null,
        },
        {
          ...annual,
          name: "5か月ごと",
          chargeAmount: 20_000,
          intervalMonths: 5,
          renewalMonth: 1,
          renewalYear: 2026,
          chargeDay: 20,
        },
        {
          ...annual,
          name: "年払い",
          chargeAmount: 12_000,
          intervalMonths: 12,
          renewalMonth: 6,
          renewalYear: 2020,
          chargeDay: 15,
        },
        {
          ...annual,
          name: "隔年",
          chargeAmount: 48_000,
          intervalMonths: 24,
          renewalMonth: 1,
          renewalYear: 2025,
        },
      ],
    });
    expect(initial.status).toBe(200);
    const first = ListRecurringCostsResponse.parse(initial.body).recurringCosts;
    expect(
      first.map((c) =>
        c.kind === "annual_reserve"
          ? {
              name: c.name,
              renewalYear: c.renewalYear,
              nextChargeMonth: c.nextChargeMonth,
              nextChargeDate: c.nextChargeDate,
            }
          : null,
      ),
    ).toEqual([
      {
        name: "2か月ごと",
        renewalYear: null,
        nextChargeMonth: { year: 2027, month: 1 },
        nextChargeDate: "2027-01-25",
      },
      {
        name: "5か月ごと",
        renewalYear: 2026,
        nextChargeMonth: { year: 2027, month: 4 },
        nextChargeDate: "2027-04-20",
      },
      {
        name: "年払い",
        renewalYear: null,
        nextChargeMonth: { year: 2027, month: 6 },
        nextChargeDate: "2027-06-15",
      },
      {
        name: "隔年",
        renewalYear: 2025,
        nextChargeMonth: { year: 2027, month: 1 },
        nextChargeDate: "2027-01-25",
      },
    ]);

    const resaved = await call("PUT", recurring, {
      recurringCosts: first.map((c) => {
        if (c.kind !== "annual_reserve" || c.nextChargeMonth === null) {
          throw new Error("まとめ払い積立の nextChargeMonth がありません");
        }
        const { installment: _, nextChargeMonth, nextChargeDate: __, ...fields } = c;
        return {
          ...fields,
          renewalYear: nextChargeMonth.year,
          renewalMonth: nextChargeMonth.month,
        };
      }),
    });
    expect(resaved.status).toBe(200);
    const second = ListRecurringCostsResponse.parse(resaved.body).recurringCosts;
    expect(
      second.map((c) =>
        c.kind === "annual_reserve"
          ? {
              name: c.name,
              renewalYear: c.renewalYear,
              nextChargeMonth: c.nextChargeMonth,
              nextChargeDate: c.nextChargeDate,
            }
          : null,
      ),
    ).toEqual([
      {
        name: "2か月ごと",
        renewalYear: null,
        nextChargeMonth: { year: 2027, month: 1 },
        nextChargeDate: "2027-01-25",
      },
      {
        name: "5か月ごと",
        renewalYear: 2027,
        nextChargeMonth: { year: 2027, month: 4 },
        nextChargeDate: "2027-04-20",
      },
      {
        name: "年払い",
        renewalYear: null,
        nextChargeMonth: { year: 2027, month: 6 },
        nextChargeDate: "2027-06-15",
      },
      {
        name: "隔年",
        renewalYear: 2027,
        nextChargeMonth: { year: 2027, month: 1 },
        nextChargeDate: "2027-01-25",
      },
    ]);
  });

  it("送り忘れ・不明な ID・重複 ID を拒み、保存済みの一覧に手を加えない", async () => {
    const call = await start();
    const saved = await call("PUT", recurring, { recurringCosts: [fixed] });
    expect(saved.status).toBe(200);
    expect(await call("PUT", recurring, { recurringCosts: [] })).toEqual({
      status: 409,
      body: { error: { type: "ActiveRecurringCostMissing", recurringCostId: 1 } },
    });
    expect(await call("PUT", recurring, { recurringCosts: [{ ...fixed, id: 999 }] })).toEqual({
      status: 404,
      body: { error: { type: "NotFound", resource: "recurring_cost" } },
    });
    const duplicate = await call("PUT", recurring, {
      recurringCosts: [
        { ...fixed, id: 1 },
        { ...fixed, id: 1 },
      ],
    });
    expect(duplicate.status).toBe(400);
    expect(ErrorResponse.parse(duplicate.body).error.type).toBe("InvalidRequest");
    expect(await call("GET", recurring)).toEqual(saved);
  });

  it("100 件を一括で新規保存・更新でき、101 件は入口で拒む", async () => {
    const call = await start();
    const rows = Array.from({ length: 100 }, (_, i) => ({
      ...fixed,
      name: `費用 ${i}`,
      amount: 100_000_000,
    }));
    expect((await call("PUT", recurring, { recurringCosts: [...rows, fixed] })).status).toBe(400);
    const created = await call("PUT", recurring, { recurringCosts: rows });
    expect(created.status).toBe(200);
    const costs = ListRecurringCostsResponse.parse(created.body).recurringCosts;
    expect(costs).toHaveLength(100);
    const changed = costs.toReversed().map((cost) => ({ ...cost, name: `${cost.name} 更新` }));
    expect(await call("PUT", recurring, { recurringCosts: changed })).toEqual({
      status: 200,
      body: { today: "2026-12-10", recurringCosts: changed },
    });
  });

  it("予算の枠とカードを一覧・更新できる", async () => {
    const call = await start();
    const initialBoxes = ListBudgetBoxesResponse.parse(
      (await call("GET", "/api/budget-boxes")).body,
    );
    expect(initialBoxes.budgetBoxes).toEqual([
      { kind: "weekday", id: 1, name: "昼ごはん", dailyAmount: 600 },
      { kind: "period", id: 2, name: "それ以外", cycleAmount: 50_000 },
    ]);
    const updatedBoxes = await call("PUT", "/api/budget-boxes", {
      budgetBoxes: [
        { id: 1, name: "平日昼", amount: 700 },
        { id: 2, name: "ほか", amount: 40_000 },
      ],
    });
    expect(updatedBoxes.status).toBe(200);
    expect(ListBudgetBoxesResponse.parse(updatedBoxes.body).budgetBoxes).toEqual([
      { kind: "weekday", id: 1, name: "平日昼", dailyAmount: 700 },
      { kind: "period", id: 2, name: "ほか", cycleAmount: 40_000 },
    ]);
    expect((await call("PUT", "/api/budget-boxes", { budgetBoxes: [] })).status).toBe(400);

    const initialCards = ListCardsResponse.parse((await call("GET", "/api/cards")).body);
    expect(initialCards.cards).toEqual([{ id: 1, name: "Aカード", archived: false }]);
    const updatedCards = await call("PUT", "/api/cards", {
      cards: [
        { id: 1, name: "Aカード", archived: false },
        { id: null, name: "Bカード", archived: false },
      ],
    });
    expect(updatedCards.status).toBe(200);
    expect(ListCardsResponse.parse(updatedCards.body).cards).toHaveLength(2);
    expect((await call("PUT", "/api/cards", { cards: [] })).status).toBe(409);
  });

  it("設定の全項目を保存し、目安日は即時、今のサイクルの枠額は据え置く", async () => {
    const call = await start();
    expect(await call("GET", settingPath)).toEqual({ status: 200, body: settings });
    expect((await call("PUT", settingPath, { variableBudget: 60_000 })).status).toBe(400);
    const updated = {
      ...settings,
      payday: 15,
      reminderOffsetDays: 1,
      defaultSalary: 300_000,
      pushEnabled: true,
      sweepRule: { kind: "ratio", label: "返済", ratioBp: 2500 },
    } satisfies UpdateSettingsRequest;
    expect(await call("PUT", settingPath, updated)).toEqual({ status: 200, body: updated });
    expect(GetSettingsResponse.parse((await call("GET", settingPath)).body)).toEqual(updated);
    const dashboard = GetDashboardResponse.parse((await call("GET", "/api/dashboard")).body);
    expect(dashboard).toMatchObject({
      settlementTargetDate: "2026-12-16",
      boxes: [
        { kind: "weekday", budgetBoxId: 1, cycleAmount: 7_200, carriedOver: 0 },
        { kind: "period", budgetBoxId: 2, cycleAmount: 20_000, cycleRemaining: 20_000 },
      ],
    });
    const fixedRule = { ...updated, sweepRule: { kind: "fixed", label: "返済", amount: 10_000 } };
    expect(await call("PUT", settingPath, fixedRule)).toEqual({ status: 200, body: fixedRule });
    expect(await call("PUT", settingPath, settings)).toEqual({ status: 200, body: settings });
  });

  it("既定カテゴリの設定と解除。存在しないカテゴリ、アーカイブ済み、および指定中のアーカイブを拒む", async () => {
    const call = await start();
    expect(
      (
        await call("PUT", "/api/categories", {
          categories: [category, { ...category, name: "交通費", archived: true }],
        })
      ).status,
    ).toBe(200);
    expect(await call("PUT", settingPath, { ...settings, shortcutDefaultCategoryId: 999 })).toEqual(
      {
        status: 404,
        body: { error: { type: "NotFound", resource: "category" } },
      },
    );
    expect(await call("PUT", settingPath, { ...settings, shortcutDefaultCategoryId: 2 })).toEqual({
      status: 422,
      body: { error: { type: "CategoryArchived" } },
    });
    expect(await call("GET", settingPath)).toEqual({ status: 200, body: settings });
    const chosen = { ...settings, shortcutDefaultCategoryId: 1 };
    expect(await call("PUT", settingPath, chosen)).toEqual({ status: 200, body: chosen });
    const archive = { categories: [{ ...category, id: 1, archived: true }] };
    expect(await call("PUT", "/api/categories", archive)).toEqual({
      status: 422,
      body: { error: { type: "ShortcutDefaultCategoryArchived" } },
    });
    expect(await call("PUT", settingPath, settings)).toEqual({ status: 200, body: settings });
    expect((await call("PUT", "/api/categories", archive)).status).toBe(200);
  });
});
