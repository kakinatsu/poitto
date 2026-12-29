import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/api/app";
import { GetDashboardResponse } from "../../src/contract/dashboard";
import { GetSettingsResponse } from "../../src/contract/settings";
import { ShortcutExpenseResponse } from "../../src/contract/shortcut";
import { PlainDate } from "../../src/domain/calendar/plain-date";
import { spentAmount } from "../../src/domain/expense/spent-amount";
import { Id } from "../../src/domain/ids";
import { Yen } from "../../src/domain/money/yen";
import { NonEmptyText } from "../../src/domain/non-empty-text";
import { buildDeps, jst, useFreshDatabase } from "../integration/deps";
import { AUDIENCE, accessToken, createKey, TEAM_DOMAIN } from "./access-token";
import { caller } from "./app";

useFreshDatabase();

const token = "test-shortcut-token";
const endpoint = "/api/shortcut/expenses";
const dashboard = "/api/dashboard";
const unauthorized = { status: 401, body: { error: { type: "Unauthorized" } } };
const category = (name: string, budgetBoxId = 2, archived = false) => ({
  id: null,
  name,
  budgetBoxId,
  archived,
});
const setUpBody = {
  payday: 25,
  defaultSalary: 200_000,
  lunchDailyAmount: 500,
  otherCycleAmount: 30_000,
  firstCycleOtherAmount: 30_000,
  balances: {
    main: 0,
    debit: 20_000,
    suica: 0,
    paypay: 0,
    cash: 0,
    cards: [],
  },
};

const start = async (shortcutToken: string | null = token) => {
  const key = await createKey("shortcut-key");
  const jwt = await accessToken(key);
  const deps = buildDeps(jst("2026-12-10T08:00"));
  const app = createApp({
    ...deps,
    access: { teamDomain: TEAM_DOMAIN, audience: AUDIENCE, keys: async () => [key.publicJwk] },
    ...(shortcutToken === null ? {} : { shortcutToken }),
  });
  const web = caller(app, jwt);
  const request = async (path: string, method: string, body: unknown, authorization?: string) => {
    const res = await app.request(path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(authorization === undefined ? {} : { Authorization: authorization }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: res.status, body: await res.json() };
  };
  const shortcut = (body: unknown) => request(endpoint, "POST", body, `Bearer ${token}`);
  const setup = async () => {
    expect((await web("POST", "/api/setup", setUpBody)).status).toBe(201);
    expect(
      (
        await web("PUT", "/api/categories", {
          categories: [category("文具", 2), category("交通費", 2), category("旧", 2, true)],
        })
      ).status,
    ).toBe(200);
  };
  return { web, request, shortcut, setup, clock: deps.clock };
};

describe("iPhone ショートカットの API（ローカル D1）", () => {
  it("シナリオ 5：専用トークンのみで記録し、JWT とは経路を分離する", async () => {
    const { web, setup, shortcut, request, clock } = await start();
    await setup();
    const body = { amount: 320, category: " 交通費 ", memo: " 切符 " };
    expect(await request(endpoint, "POST", body)).toEqual(unauthorized);
    expect(await request(endpoint, "POST", body, "Bearer test-shortcut-tokeX")).toEqual(
      unauthorized,
    );
    expect(await request(endpoint, "POST", body, "Bearer short")).toEqual(unauthorized);
    expect(await web("POST", endpoint, body)).toEqual(unauthorized);
    expect(await request(dashboard, "GET", undefined, `Bearer ${token}`)).toEqual(unauthorized);
    expect(
      await request("/api/expenses", "POST", { amount: 1, categoryId: 1 }, `Bearer ${token}`),
    ).toEqual(unauthorized);
    expect(await request(endpoint, "GET", undefined, `Bearer ${token}`)).toEqual(unauthorized);
    const before = GetDashboardResponse.parse((await web("GET", dashboard)).body);
    expect(before.boxes[1]).toMatchObject({ cycleRemaining: 30_000 });
    clock.set(jst("2026-12-11T00:05")); // UTC ではまだ 12 月 10 日
    const r = await shortcut(body);
    expect(r.status).toBe(201);
    expect(ShortcutExpenseResponse.parse(r.body)).toEqual({
      expense: {
        id: 1,
        occurredOn: "2026-12-11",
        amount: 320,
        pointsUsed: 0,
        categoryId: 2,
        memo: "切符",
        fromSavings: false,
        createdAt: "2026-12-10T15:05:00.000Z",
        source: "shortcut",
      },
      categoryName: "交通費",
      duplicated: false,
    });
    expect(GetDashboardResponse.parse((await web("GET", dashboard)).body).boxes[1]).toMatchObject({
      cycleRemaining: 29_680,
    });
  });

  it("シナリオ 6：既定未設定の省略は 422、名前の指定なら 1 円以上を登録でき、ポイント欄は拒む", async () => {
    const { setup, shortcut } = await start();
    expect(await shortcut({ amount: 1 })).toEqual({
      status: 409,
      body: { error: { type: "NotSetUp" } },
    });
    await setup();
    expect(await shortcut({ amount: 1 })).toEqual({
      status: 422,
      body: { error: { type: "DefaultCategoryNotSet" } },
    });
    expect(await shortcut({ amount: 1, category: " " })).toEqual({
      status: 422,
      body: { error: { type: "DefaultCategoryNotSet" } },
    });
    const r = await shortcut({ amount: 90, category: "文具" });
    expect(r.status).toBe(201);
    expect(ShortcutExpenseResponse.parse(r.body).expense.pointsUsed).toBe(0);
  });

  it("設定後は空文字のカテゴリも既定にし、空のメモ・送信 ID では重複扱いしない", async () => {
    const { setup, web, shortcut } = await start();
    await setup();
    const settings = GetSettingsResponse.parse((await web("GET", "/api/settings")).body);
    expect(
      (await web("PUT", "/api/settings", { ...settings, shortcutDefaultCategoryId: 1 })).status,
    ).toBe(200);
    const body = { amount: 1, category: " ", memo: " ", clientRequestId: " " };
    const a = await shortcut(body);
    const b = await shortcut(body);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(ShortcutExpenseResponse.parse(a.body)).toMatchObject({
      expense: { id: 1, memo: null },
      categoryName: "文具",
      duplicated: false,
    });
    expect(ShortcutExpenseResponse.parse(b.body).expense.id).toBe(2);
  });

  it("アーカイブ済み・不明・発生日の指定・0円・ポイント指定は拒み、DB に書かない", async () => {
    const { setup, shortcut } = await start();
    await setup();
    expect(await shortcut({ amount: 1, category: "旧" })).toEqual({
      status: 422,
      body: { error: { type: "CategoryArchived" } },
    });
    expect(await shortcut({ amount: 1, category: "文" })).toEqual({
      status: 404,
      body: { error: { type: "NotFound", resource: "category" } },
    });
    expect((await shortcut({ amount: 0, category: "文具" })).status).toBe(400);
    expect((await shortcut({ amount: 1, paymentKind: "debit", category: "文具" })).status).toBe(
      400,
    );
    expect((await shortcut({ amount: 1, pointsUsed: 1, category: "文具" })).status).toBe(400);
    expect((await shortcut({ amount: 1, fromSavings: true, category: "文具" })).status).toBe(400);
    expect((await shortcut({ amount: 1, category: "文具", occurredOn: "2026-12-10" })).status).toBe(
      400,
    );
    expect(await env.DB.prepare("SELECT count(*) AS count FROM expenses").first("count")).toBe(0);
  });

  it.each([null, "", "  "])("Secret が無効 (%s) なら専用経路のみ 401", async (secret) => {
    const { setup, web, shortcut } = await start(secret);
    await setup();
    expect(await shortcut({ amount: 1, category: "文具" })).toEqual(unauthorized);
    expect((await web("GET", dashboard)).status).toBe(200);
  });

  it("同じ送信 ID の並行登録では 1 件だけ保存し、内容が異なる再送でも元の支出を返す", async () => {
    const { setup, shortcut, clock } = await start();
    await setup();
    const a = { amount: 450, category: "文具", clientRequestId: " order-1 ", memo: "最初" };
    const pair = await Promise.all([shortcut(a), shortcut(a)]);
    expect(pair.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 201]);
    const [first, duplicate] = [
      pair.find((r) => r.status === 201),
      pair.find((r) => r.status === 200),
    ];
    const stored = ShortcutExpenseResponse.parse(first?.body);
    expect(ShortcutExpenseResponse.parse(duplicate?.body)).toEqual({ ...stored, duplicated: true });
    clock.set(jst("2026-12-11T13:00"));
    const repeat = await shortcut({ amount: 900, category: "不明", clientRequestId: "order-1" });
    expect(repeat.status).toBe(200);
    expect(ShortcutExpenseResponse.parse(repeat.body)).toEqual({ ...stored, duplicated: true });
    expect(await env.DB.prepare("SELECT count(*) AS count FROM expenses").first("count")).toBe(1);
  });

  it("初回確認に見えなかった既存 ID に対し、INSERT 側も元の支出を返してトリガーを二重に動かさない", async () => {
    const { setup } = await start();
    await setup();
    const deps = buildDeps(jst("2026-12-10T08:00"));
    const now = deps.clock.now();
    const base = {
      cycleId: Id.of<"Cycle">(1).unwrap(),
      categoryId: Id.of<"Category">(1).unwrap(),
      occurredOn: PlainDate.fromInstant(now),
      spent: spentAmount(Yen.input.nonNegative(300).unwrap(), Yen.zero).unwrap(),
      memo: null,
      fromSavings: false,
      source: "shortcut",
    } as const;
    const key = NonEmptyText.of("same-request").unwrap();
    const inserted = await deps.expenses.insertShortcut(base, key, now);
    expect(inserted.duplicated).toBe(false);
    const second = await deps.expenses.insertShortcut(
      { ...base, spent: spentAmount(Yen.input.nonNegative(700).unwrap(), Yen.zero).unwrap() },
      key,
      now,
    );
    expect(second).toEqual({ ...inserted, duplicated: true, categoryName: "文具" });
    expect(
      await env.DB.prepare("SELECT expense_change_count FROM cycles").first("expense_change_count"),
    ).toBe(1);
    await expect(
      deps.expenses.insertShortcut(
        { ...base, categoryId: Id.of<"Category">(999).unwrap() },
        NonEmptyText.of("fk-error").unwrap(),
        now,
      ),
    ).rejects.toThrow();
  });
});

const fill = async (cycleId: number, day: string, count: number) => {
  await env.DB.prepare(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
     INSERT INTO expenses (cycle_id, occurred_on, amount, points_used, category_id, source, created_at, updated_at)
     SELECT ?, ?, 100000000, 0, 1, 'web', 'x', 'x' FROM n`,
  )
    .bind(count, cycleId, day)
    .run();
};

describe("ショートカットからも日次入力合計を Web と同じ上限で止める", () => {
  it("サイクル合計がちょうど 1 兆円なら受け付け、さらに 1 円は拒む", async () => {
    const { setup, shortcut, clock } = await start();
    await setup();
    await fill(1, "2026-12-10", 9_999);
    clock.set(jst("2026-12-14T09:00"));
    const request = { amount: 100_000_000, category: "交通費", clientRequestId: "at-limit" };
    const saved = await shortcut(request);
    expect(saved.status).toBe(201);
    expect(await shortcut({ amount: 1, category: "交通費" })).toEqual({
      status: 422,
      body: { error: { type: "AboveTotalLimit", scope: "cycle_expenses" } },
    });
    const again = await shortcut(request);
    expect(again.status).toBe(200);
    expect(ShortcutExpenseResponse.parse(again.body).expense).toEqual(
      ShortcutExpenseResponse.parse(saved.body).expense,
    );
    expect(await env.DB.prepare("SELECT count(*) AS count FROM expenses").first("count")).toBe(
      10_000,
    );
  });

  it("同じ暦週なら閉じたサイクルの記録も合算する", async () => {
    const { setup, shortcut } = await start();
    await setup();
    await env.DB.prepare(
      "UPDATE cycles SET closed_at = '2026-12-10T00:00:00.000Z' WHERE id = 1",
    ).run();
    await env.DB.prepare(
      "INSERT INTO cycles (id, started_at, opening_net_balance) VALUES (99, '2026-12-07T00:00:00.000Z', 0)",
    ).run();
    await fill(99, "2026-12-09", 10_000);
    await env.DB.prepare(
      "UPDATE cycles SET closed_at = '2026-12-10T00:00:00.000Z' WHERE id = 99",
    ).run();
    await env.DB.prepare("UPDATE cycles SET closed_at = NULL WHERE id = 1").run();
    expect(await shortcut({ amount: 1, category: "交通費" })).toEqual({
      status: 422,
      body: { error: { type: "AboveTotalLimit", scope: "week_expenses" } },
    });
    expect(
      await env.DB.prepare("SELECT count(*) AS count FROM expenses WHERE cycle_id = 1").first(
        "count",
      ),
    ).toBe(0);
  });

  it("確認と集計の間に同じ ID が登録された場合も、上限エラーではなく元の支出を返す", async () => {
    const { setup } = await start();
    await setup();
    await fill(1, "2026-12-10", 9_999);
    const deps = buildDeps(jst("2026-12-14T09:00"));
    const id = NonEmptyText.of("concurrent-at-limit").unwrap();
    const app = createApp({
      ...deps,
      access: null,
      shortcutToken: token,
      expenses: {
        ...deps.expenses,
        cycleTotal: async (cycleId) => {
          const now = deps.clock.now();
          await deps.expenses.insertShortcut(
            {
              cycleId,
              categoryId: Id.of<"Category">(2).unwrap(),
              occurredOn: PlainDate.fromInstant(now),
              spent: spentAmount(Yen.input.nonNegative(100_000_000).unwrap(), Yen.zero).unwrap(),
              fromSavings: false,
              source: "shortcut",
              memo: null,
            },
            id,
            now,
          );
          return deps.expenses.cycleTotal(cycleId);
        },
      },
    });
    const result = await app.request(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ amount: 100_000_000, category: "交通費", clientRequestId: id }),
    });
    expect(result.status).toBe(200);
    expect(ShortcutExpenseResponse.parse(await result.json())).toMatchObject({
      duplicated: true,
      expense: { amount: 100_000_000 },
    });
    expect(
      await env.DB.prepare("SELECT count(*) AS count FROM expenses WHERE client_request_id = ?")
        .bind(id)
        .first("count"),
    ).toBe(1);
  });
});
