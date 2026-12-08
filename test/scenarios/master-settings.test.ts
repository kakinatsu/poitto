import { beforeAll, describe, expect, it } from "vitest";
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
  variableBudget: 50_000,
  dailyCapAmount: null,
  pushEnabled: false,
  externalPaymentLabel: "Suica",
  shortcutDefaultCategoryId: null,
  sweepRule: { kind: "savings_only" },
} satisfies UpdateSettingsRequest;
const recurring = "/api/recurring-costs";
const settingPath = "/api/settings";
const category = {
  id: null,
  name: "食費",
  defaultPaymentKind: "debit",
  cycleLimit: null,
  countsTowardDailyCap: true,
  archived: false,
};
const fixed = {
  id: null,
  name: "家賃",
  costGroup: "living",
  archived: false,
  kind: "fixed",
  amount: 70_000,
};
const annual = {
  id: null,
  name: "年払い",
  costGroup: "subscription",
  archived: false,
  kind: "annual_reserve",
  annualAmount: 13,
  renewalMonth: 6,
};
const variable = {
  id: null,
  name: "電気代",
  costGroup: "living",
  archived: false,
  kind: "variable",
  referenceAmount: 8_000,
};
const occasional = {
  id: null,
  name: "水道代",
  costGroup: "living",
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
    variableBudget: 50_000,
    debitOpeningBalance: 20_000,
  });
  expect(result.status).toBe(201);
  return call;
};

describe("定期支出マスタと設定の HTTP API", () => {
  it("Access が必要。認証済みでも、初回セットアップ前は GET/PUT とも 409", async () => {
    const { app } = buildApp(key);
    const signedIn = caller(app, token);
    for (const [path, body] of [
      [recurring, { recurringCosts: [] }],
      [settingPath, settings],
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
    expect(await call("GET", recurring)).toEqual({ status: 200, body: { recurringCosts: [] } });
    expect(await call("PUT", recurring, { recurringCosts: [] })).toEqual({
      status: 200,
      body: { recurringCosts: [] },
    });
    const saved = await call("PUT", recurring, {
      recurringCosts: [fixed, annual, variable, occasional],
    });
    const expected = [
      { ...fixed, id: 1 },
      { ...annual, id: 2, installment: 2 },
      { ...variable, id: 3 },
      { ...occasional, id: 4 },
    ];
    expect(saved.status).toBe(200);
    expect(ListRecurringCostsResponse.parse(saved.body).recurringCosts).toEqual(expected);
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
      body: { recurringCosts: changed },
    });
  });

  it("設定の全項目を保存し、目安日・ペースは即時、今の変動費枠は据え置く", async () => {
    const call = await start();
    expect(await call("GET", settingPath)).toEqual({ status: 200, body: settings });
    expect((await call("PUT", settingPath, { variableBudget: 60_000 })).status).toBe(400);
    const updated = {
      ...settings,
      payday: 15,
      reminderOffsetDays: 1,
      defaultSalary: 300_000,
      variableBudget: 60_000,
      dailyCapAmount: 1_000,
      pushEnabled: true,
      externalPaymentLabel: "外部",
      sweepRule: { kind: "ratio", label: "返済", ratioBp: 2500 },
    } satisfies UpdateSettingsRequest;
    expect(await call("PUT", settingPath, updated)).toEqual({ status: 200, body: updated });
    expect(GetSettingsResponse.parse((await call("GET", settingPath)).body)).toEqual(updated);
    const dashboard = GetDashboardResponse.parse((await call("GET", "/api/dashboard")).body);
    expect(dashboard).toMatchObject({
      settlementTargetDate: "2026-12-16",
      spendableRemaining: 20_000,
      pace: { kind: "on_track", daysLeft: 6, perDay: 3_333 },
      dailyCap: { amount: 1_000 },
      external: { label: "外部" },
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
