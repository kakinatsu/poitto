// 段階 3 の縦串（coding-guide §7）：初回セットアップ → カテゴリの登録 → 支出の記録 → ダッシュボードに反映
// 応答は contract のスキーマで読み、API と画面が共有する形とずれていないことも確かめる
import { describe, expect, it } from "vitest";
import { ListCategoriesResponse } from "../../src/contract/category";
import { GetDashboardResponse } from "../../src/contract/dashboard";
import { ErrorResponse } from "../../src/contract/error";
import { RecordExpenseResponse } from "../../src/contract/expense";
import { SetUpResponse } from "../../src/contract/setup";
import { jst, useFreshDatabase } from "../integration/deps";
import { accessToken, createKey } from "./access-token";
import { buildApp, caller } from "./app";

useFreshDatabase();

const setUpBody = {
  payday: 25,
  defaultSalary: 250_000,
  variableBudget: 50_000,
  debitOpeningBalance: 20_000,
};
const category = (name: string, id: number | null = null) => ({
  id,
  name,
  defaultPaymentKind: "debit",
  cycleLimit: null,
  countsTowardDailyCap: true,
  archived: false,
});

const start = async () => {
  const key = await createKey("k1");
  const { app, clock } = buildApp(key);
  return { call: caller(app, await accessToken(key)), clock };
};

describe("初回セットアップから支出の記録まで", () => {
  it("セットアップ前は 409 NotSetUp。済ませると支出がダッシュボードに反映される", async () => {
    const { call, clock } = await start();
    const before = await call("GET", "/api/dashboard");
    expect(before.status).toBe(409);
    expect(ErrorResponse.parse(before.body)).toEqual({ error: { type: "NotSetUp" } });

    const setUp = await call("POST", "/api/setup", setUpBody);
    expect(setUp.status).toBe(201);
    expect(SetUpResponse.parse(setUp.body).cycle).toEqual({
      id: 1,
      startedAt: "2026-12-09T23:00:00.000Z",
      debitOpeningBalance: 20_000,
      variableBudget: 20_000,
    });

    const categories = await call("PUT", "/api/categories", { categories: [category("食費")] });
    expect(categories.status).toBe(200);
    expect(ListCategoriesResponse.parse(categories.body).categories).toEqual([
      { ...category("食費", 1) },
    ]);

    const initial = GetDashboardResponse.parse((await call("GET", "/api/dashboard")).body);
    expect(initial.spendableRemaining).toBe(20_000);

    clock.set(jst("2026-12-10T12:30"));
    const expense = await call("POST", "/api/expenses", {
      amount: 1_200,
      categoryId: 1,
      memo: " ランチ ",
    });
    expect(expense.status).toBe(201);
    expect(RecordExpenseResponse.parse(expense.body)).toEqual({
      id: 1,
      occurredOn: "2026-12-10",
      amount: 1_200,
      categoryId: 1,
      paymentKind: "debit",
      memo: "ランチ",
      source: "web",
    });

    const after = GetDashboardResponse.parse((await call("GET", "/api/dashboard")).body);
    expect(after).toEqual({
      today: "2026-12-10",
      cycleStartedOn: "2026-12-10",
      settlementTargetDate: "2026-12-28",
      spendableRemaining: 18_800,
      debitTheoreticalBalance: 18_800,
      external: { label: "Suica", total: 0 },
      categoryRemaining: [],
      dailyCap: null,
      pace: { kind: "on_track", daysLeft: 18, perDay: 1_044 },
    });
  });
});

describe("失敗の応答（domain-design §8）", () => {
  it("形の誤りは 400 InvalidRequest。知らないキーも拒む", async () => {
    const { call } = await start();
    const r = await call("POST", "/api/setup", { ...setUpBody, payDay: 25 });
    expect(r.status).toBe(400);
    expect(ErrorResponse.parse(r.body).error.type).toBe("InvalidRequest");
  });

  it("2 回目のセットアップは 409 AlreadySetUp", async () => {
    const { call } = await start();
    await call("POST", "/api/setup", setUpBody);
    const r = await call("POST", "/api/setup", setUpBody);
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: { type: "AlreadySetUp" } });
  });

  it("支出：範囲外の発生日は 422、無いカテゴリは 404、アーカイブ済みは 422、上限は 422", async () => {
    const { call } = await start();
    await call("POST", "/api/setup", setUpBody);
    await call("PUT", "/api/categories", {
      categories: [category("食費"), { ...category("旧"), archived: true }],
    });
    const early = await call("POST", "/api/expenses", {
      amount: 1,
      categoryId: 1,
      occurredOn: "2026-12-09",
    });
    expect(early.status).toBe(422);
    expect(early.body).toEqual({
      error: { type: "OccurredOnOutOfRange", earliest: "2026-12-10", latest: "2026-12-10" },
    });
    const missing = await call("POST", "/api/expenses", { amount: 1, categoryId: 9 });
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: { type: "NotFound", resource: "category" } });
    const archived = await call("POST", "/api/expenses", { amount: 1, categoryId: 2 });
    expect(archived.status).toBe(422);
    expect(archived.body).toEqual({ error: { type: "CategoryArchived" } });
  });

  it("カテゴリ：id の重複は 400、名前の重複は 422、送り忘れは 409", async () => {
    const { call } = await start();
    await call("POST", "/api/setup", setUpBody);
    await call("PUT", "/api/categories", { categories: [category("食費"), category("日用品")] });
    const dupId = await call("PUT", "/api/categories", {
      categories: [category("食費", 1), category("日用品", 1)],
    });
    expect(dupId.status).toBe(400);
    expect(ErrorResponse.parse(dupId.body).error.type).toBe("InvalidRequest");
    const dupName = await call("PUT", "/api/categories", {
      categories: [category("食費", 1), category("食費", 2)],
    });
    expect(dupName.status).toBe(422);
    expect(dupName.body).toEqual({ error: { type: "CategoryNameDuplicated", name: "食費" } });
    const missing = await call("PUT", "/api/categories", { categories: [category("食費", 1)] });
    expect(missing.status).toBe(409);
    expect(missing.body).toEqual({ error: { type: "ActiveCategoryMissing", categoryId: 2 } });
  });

  it("想定外の失敗は 500 InternalError で、中身を応答に出さない", async () => {
    const { call } = await start();
    const { env } = await import("cloudflare:workers");
    await env.DB.prepare("DROP TABLE settings").run();
    const r = await call("GET", "/api/dashboard");
    expect(r.status).toBe(500);
    expect(r.body).toEqual({ error: { type: "InternalError" } });
  });
});
