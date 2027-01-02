// 段階 3 の縦串（coding-guide §7）：初回セットアップ → カテゴリの登録 → 支出の記録 → ダッシュボードに反映
// 応答は contract のスキーマで読み、API と画面が共有する形とずれていないことも確かめる
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/api/app";
import { ListCategoriesResponse } from "../../src/contract/category";
import { GetDashboardResponse } from "../../src/contract/dashboard";
import { ErrorResponse } from "../../src/contract/error";
import { RecordExpenseResponse } from "../../src/contract/expense";
import { SetUpResponse } from "../../src/contract/setup";
import { Id } from "../../src/domain/ids";
import { NonEmptyText } from "../../src/domain/non-empty-text";
import { updateCategories } from "../../src/usecase/category/categories";
import { buildDeps, jst, useFreshDatabase } from "../integration/deps";
import { AUDIENCE, accessToken, createKey, TEAM_DOMAIN } from "./access-token";
import { buildApp, caller } from "./app";

useFreshDatabase();

const setUpBody = {
  payday: 25,
  defaultSalary: 250_000,
  lunchDailyAmount: 600,
  otherCycleAmount: 30_000,
  firstCycleOtherAmount: 20_000,
  balances: {
    main: 100_000,
    debit: 20_000,
    suica: 0,
    paypay: 0,
    cash: 0,
    cards: [],
  },
};
const category = (name: string, id: number | null = null, budgetBoxId = 2) => ({
  id,
  name,
  budgetBoxId,
  archived: false,
});

const categoryInput = (name: string, budgetBoxId = 2) => ({
  id: null,
  name: NonEmptyText.of(name).unwrap(),
  budgetBoxId: Id.of<"BudgetBox">(budgetBoxId).unwrap(),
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
      openingNetBalance: 120_000,
      boxes: [
        { kind: "weekday", budgetBoxId: 1, dailyAmount: 600, cycleAmount: 7_200 },
        { kind: "period", budgetBoxId: 2, cycleAmount: 20_000 },
      ],
    });

    const categories = await call("PUT", "/api/categories", { categories: [category("食費")] });
    expect(categories.status).toBe(200);
    expect(ListCategoriesResponse.parse(categories.body).categories).toEqual([
      { ...category("食費", 1) },
    ]);

    const initial = GetDashboardResponse.parse((await call("GET", "/api/dashboard")).body);
    expect(initial.boxes[1]).toMatchObject({ cycleRemaining: 20_000 });

    clock.set(jst("2026-12-10T12:30"));
    const expense = await call("POST", "/api/expenses", {
      amount: 1_200,
      categoryId: 1,
      memo: " ランチ ",
    });
    expect(expense.status).toBe(201);
    expect(RecordExpenseResponse.parse(expense.body)).toEqual({
      expense: {
        id: 1,
        occurredOn: "2026-12-10",
        amount: 1_200,
        pointsUsed: 0,
        categoryId: 1,
        memo: "ランチ",
        fromSavings: false,
        createdAt: "2026-12-10T03:30:00.000Z",
        source: "web",
      },
      box: {
        kind: "period",
        budgetBoxId: 2,
        name: "それ以外",
        cycleAmount: 20_000,
        weekAllowance: 4_444,
        weekAllowanceChange: 0,
        weekRemaining: 3_244,
        cycleRemaining: 18_800,
        overflowReceived: 0,
        dailyGuide: 1_111,
      },
      fromSavingsTotal: 0,
    });

    const after = GetDashboardResponse.parse((await call("GET", "/api/dashboard")).body);
    expect(after).toEqual({
      cycleId: 1,
      today: "2026-12-10",
      cycleStartedOn: "2026-12-10",
      settlementTargetDate: "2026-12-28",
      boxes: [
        {
          kind: "weekday",
          budgetBoxId: 1,
          name: "昼ごはん",
          dailyAmount: 600,
          cycleAmount: 7_200,
          today: { kind: "weekday", remaining: 600 },
          carriedOver: 0,
          overflowToday: null,
        },
        {
          kind: "period",
          budgetBoxId: 2,
          name: "それ以外",
          cycleAmount: 20_000,
          weekAllowance: 4_444,
          weekAllowanceChange: 0,
          weekRemaining: 3_244,
          cycleRemaining: 18_800,
          overflowReceived: 0,
          dailyGuide: 1_111,
        },
      ],
      fromSavingsTotal: 0,
      settlementDue: false,
    });
  });

  it("昼ごはんの貯めた分と超過は、進行中のサイクルの過去の記録から求め、修正・削除にも追従する（Issue #147）", async () => {
    const { call, clock } = await start();
    clock.set(jst("2027-02-01T08:00")); // 月曜日。精算目安日は 2/22
    await call("POST", "/api/setup", { ...setUpBody, payday: 19, firstCycleOtherAmount: 21_000 });
    await call("PUT", "/api/categories", { categories: [category("昼ごはん", null, 1)] });
    clock.set(jst("2027-02-04T20:00"));
    const lunch = async (occurredOn: string, amount: number) =>
      RecordExpenseResponse.parse(
        (await call("POST", "/api/expenses", { amount, categoryId: 1, occurredOn })).body,
      );
    const boxes = async () =>
      GetDashboardResponse.parse((await call("GET", "/api/dashboard")).body).boxes;

    await lunch("2027-02-01", 450);
    const wednesday = await lunch("2027-02-03", 1_200);
    // 前の日までの記録だけがある状態（計算例の 2/4 の朝）
    expect(await boxes()).toMatchObject([
      { today: { kind: "weekday", remaining: 600 }, carriedOver: 150, overflowToday: null },
      { cycleRemaining: 21_000, weekRemaining: 7_000, overflowReceived: 0, dailyGuide: 1_166 },
    ]);
    const thursday = await lunch("2027-02-04", 900);
    expect(thursday.box).toMatchObject({
      today: { kind: "weekday", remaining: 0 },
      carriedOver: 0,
      overflowToday: { fromBoxName: "それ以外", amount: 150 },
    });
    expect((await boxes())[1]).toMatchObject({
      cycleRemaining: 20_850,
      weekRemaining: 6_850,
      overflowReceived: 150,
      dailyGuide: 1_166,
    });

    await call("PATCH", `/api/expenses/${wednesday.expense.id}`, { amount: 1_400 });
    expect(await boxes()).toMatchObject([
      { carriedOver: 0, overflowToday: { amount: 300 } },
      { cycleRemaining: 20_650, overflowReceived: 350 },
    ]);
    await call("DELETE", `/api/expenses/${wednesday.expense.id}`);
    // 水曜の分の 600 が貯まり、150 + 600 + 600 から木曜の超えた 300 を使う
    expect(await boxes()).toMatchObject([
      { carriedOver: 1_050, overflowToday: null },
      { cycleRemaining: 21_000, overflowReceived: 0 },
    ]);
  });

  it("貯金から出す印は枠の集計から除き、編集・削除で枠の残りと合計が追従する（Issue #182 例 1）", async () => {
    const { call, clock } = await start();
    clock.set(jst("2027-02-01T08:00")); // 月曜日。精算目安日は 2027-02-22
    await call("POST", "/api/setup", { ...setUpBody, payday: 19, firstCycleOtherAmount: 21_000 });
    await call("PUT", "/api/categories", {
      categories: [category("昼ごはん", null, 1), category("ふるさと納税", null, 2)],
    });
    const dashboard = async () =>
      GetDashboardResponse.parse((await call("GET", "/api/dashboard")).body);

    // 2/1 に印なしで 10,000 円を記録（例 1：印なし）
    const recorded = RecordExpenseResponse.parse(
      (await call("POST", "/api/expenses", { amount: 10_000, categoryId: 2 })).body,
    );
    expect(recorded.expense.fromSavings).toBe(false);
    expect(recorded.fromSavingsTotal).toBe(0);
    expect(await dashboard()).toMatchObject({
      fromSavingsTotal: 0,
      boxes: [{ kind: "weekday" }, { weekRemaining: -3_000, cycleRemaining: 11_000 }],
    });
    clock.set(jst("2027-02-02T08:00"));
    expect((await dashboard()).boxes[1]).toMatchObject({ dailyGuide: 550 });

    // 印をオンへ編集（例 1：印あり）
    const patched = await call("PATCH", `/api/expenses/${recorded.expense.id}`, {
      fromSavings: true,
    });
    expect(patched.status).toBe(200);
    expect(await dashboard()).toMatchObject({
      fromSavingsTotal: 10_000,
      boxes: [
        { kind: "weekday" },
        { weekRemaining: 7_000, cycleRemaining: 21_000, dailyGuide: 1_050 },
      ],
    });

    // 昼ごはんカテゴリに印ありで大きな支出を記録しても、今日の残り・貯めた分・超過が変わらない
    const lunchBefore = (await dashboard()).boxes;
    const lunchSavings = RecordExpenseResponse.parse(
      (
        await call("POST", "/api/expenses", {
          amount: 5_000,
          categoryId: 1,
          fromSavings: true,
        })
      ).body,
    );
    expect(lunchSavings.expense.fromSavings).toBe(true);
    expect(lunchSavings.fromSavingsTotal).toBe(15_000);
    const afterLunch = await dashboard();
    expect(afterLunch.boxes).toEqual(lunchBefore);
    expect(afterLunch.fromSavingsTotal).toBe(15_000);

    // 印をオフに戻すと枠から引かれ、削除すると合計から消える
    expect(
      (await call("PATCH", `/api/expenses/${recorded.expense.id}`, { fromSavings: false })).status,
    ).toBe(200);
    expect(await dashboard()).toMatchObject({
      fromSavingsTotal: 5_000,
      boxes: [{ kind: "weekday" }, { weekRemaining: -3_000, cycleRemaining: 11_000 }],
    });
    expect((await call("DELETE", `/api/expenses/${lunchSavings.expense.id}`)).status).toBe(204);
    expect((await dashboard()).fromSavingsTotal).toBe(0);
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

  it("想定外の失敗のログには、種類と操作だけを出し、SQL の引数（金額・メモ）を出さない", async () => {
    const { call } = await start();
    await call("POST", "/api/setup", setUpBody);
    await call("PUT", "/api/categories", { categories: [category("食費")] });
    const { env } = await import("cloudflare:workers");
    // 支出の書き込みだけを失敗させる
    await env.DB.prepare(
      "CREATE TRIGGER boom BEFORE INSERT ON expenses BEGIN SELECT RAISE(ABORT, 'boom'); END",
    ).run();
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = await call("POST", "/api/expenses", {
        amount: 987_654,
        categoryId: 1,
        memo: "ひみつのメモ",
      });
      expect(r.status).toBe(500);
      expect(logged).toHaveBeenCalledTimes(1);
      const line = String(logged.mock.calls[0]?.[0]);
      expect(JSON.parse(line)).toEqual({
        event: "unexpected_error",
        error: expect.any(String),
        cause: expect.any(String),
        operation: "POST /api/expenses",
        rayId: null,
      });
      expect(line).not.toContain("987654");
      expect(line).not.toContain("ひみつのメモ");
    } finally {
      logged.mockRestore();
    }
  });

  it("本文が JSON として読めないときは、500 ではなく 400 InvalidRequest", async () => {
    const key = await createKey("k1");
    const { app } = buildApp(key);
    const token = await accessToken(key);
    const send = async (body: string) => {
      const response = await app.request("/api/setup", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": token, "Content-Type": "application/json" },
        body,
      });
      return { status: response.status, body: await response.json() };
    };
    const invalid = {
      error: {
        type: "InvalidRequest",
        issues: [{ path: [], message: "本文が JSON として読めません" }],
      },
    };
    // 途中で切れた JSON と、空の本文
    expect(await send('{"payday": 25, "defaultSal')).toEqual({ status: 400, body: invalid });
    expect(await send("")).toEqual({ status: 400, body: invalid });
    // 読める JSON で形が違うものは、これまでどおり Zod の検証の 400
    const empty = await send("{}");
    expect(empty.status).toBe(400);
    expect(ErrorResponse.parse(empty.body).error.type).toBe("InvalidRequest");
  });

  it("一覧を読んで確かめた後に別の更新が入ったカテゴリの更新は、409 CategoriesChanged", async () => {
    const key = await createKey("k1");
    const deps = buildDeps(jst("2026-12-10T08:00"));
    // API を通った保存の回数。2 回目（交通費を足す更新）の書き込みの直前に、別の更新を割り込ませる
    const saves = { count: 0 };
    const app = createApp({
      ...deps,
      categories: {
        ...deps.categories,
        save: async (...args: Parameters<typeof deps.categories.save>) => {
          saves.count += 1;
          if (saves.count === 2) {
            await updateCategories(deps, [
              { ...categoryInput("食費"), id: Id.of<"Category">(1).unwrap() },
              categoryInput("日用品"),
            ]);
          }
          return deps.categories.save(...args);
        },
      },
      access: { teamDomain: TEAM_DOMAIN, audience: AUDIENCE, keys: async () => [key.publicJwk] },
    });
    const call = caller(app, await accessToken(key));
    await call("POST", "/api/setup", setUpBody);
    await call("PUT", "/api/categories", { categories: [category("食費")] });
    const r = await call("PUT", "/api/categories", {
      categories: [category("食費", 1), category("交通費")],
    });
    expect(r).toEqual({ status: 409, body: { error: { type: "CategoriesChanged" } } });
  });
});
