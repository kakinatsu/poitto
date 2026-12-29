import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { StatementResponse } from "../../src/contract/statement";
import { useFreshDatabase } from "../integration/deps";
import { accessToken, createKey } from "./access-token";
import { buildApp, caller } from "./app";

useFreshDatabase();
it("認証済み GET で選択サイクルの明細と精算調整を取得する", async () => {
  const key = await createKey("k1");
  const { app } = buildApp(key);
  const call = caller(app, await accessToken(key));
  const path = "/api/statement?cycleId=1";
  expect((await app.request(path)).status).toBe(401);
  expect((await call("GET", "/api/statement?cycleId=1&from=2026-12-01")).status).toBe(400);
  expect((await call("GET", path)).status).toBe(409);
  expect(
    (
      await call("POST", "/api/setup", {
        payday: 25,
        defaultSalary: 50000,
        lunchDailyAmount: 0,
        otherCycleAmount: 20000,
        firstCycleOtherAmount: 20000,
        balances: {
          main: 0,
          debit: 20000,
          suica: 0,
          paypay: 0,
          cash: 0,
          cards: [],
        },
      })
    ).status,
  ).toBe(201);
  expect(await call("GET", "/api/statement?cycleId=2")).toEqual({
    status: 404,
    body: { error: { type: "NotFound", resource: "cycle" } },
  });
  expect(
    (
      await call("PUT", "/api/categories", {
        categories: [
          {
            id: null,
            name: "食費",
            budgetBoxId: 2,
            archived: false,
          },
        ],
      })
    ).status,
  ).toBe(200);
  for (const [amount, pointsUsed, memo] of [
    [300, 0, "朝"],
    [200, 100, "昼"],
  ]) {
    expect(
      (await call("POST", "/api/expenses", { categoryId: 1, amount, pointsUsed, memo })).status,
    ).toBe(201);
  }
  const markdown = `## 支出明細
- 2026-12-10 | 食費 | 朝 | 300円
- 2026-12-10 | 食費 | 昼 | 200円（元 300円、ポイント 100）

## カテゴリ別合計
- 食費：500円

## 合計
- 普段の支出：500円`;
  const current = await call("GET", path);
  expect(current.status).toBe(200);
  expect(StatementResponse.parse(current.body).markdown).toBe(markdown);
  await env.DB.batch([
    env.DB.prepare("UPDATE cycles SET closed_at='2026-12-10T01:00:00.000Z' WHERE id=1"),
    env.DB.prepare(
      "INSERT INTO cycles (started_at,opening_net_balance) VALUES ('2026-12-10T01:00:00.000Z',20000)",
    ),
    env.DB.prepare(
      "INSERT INTO settlements (cycle_id,status,current_step,salary,balances_change_count,next_variable_budget,net_balance,charged_cost_total,previous_outflow,expected_net_balance,unrecorded_amount,flow_sweep,main_required,total_sweep,debit_refill,extra_repayment,savings,started_at,completed_at) VALUES (1,'completed',5,50000,0,20000,20720,0,0,20700,-20,0,0,0,0,0,0,'2026-12-10T00:00:00.000Z','2026-12-10T00:00:00.000Z')",
    ),
    env.DB.prepare(
      "INSERT INTO expenses (cycle_id,occurred_on,category_id,amount,points_used,source,created_at,updated_at) VALUES (2,'2026-12-10',1,999,0,'web','2026-12-10','2026-12-10')",
    ),
  ]);
  expect(await call("GET", path)).toEqual({
    status: 200,
    body: { markdown: `${markdown}\n- 記録漏れ：-20円\n- 使った額の全部：480円` },
  });
});

it("貯金から出した支出は明細に添え、カテゴリ別合計から除いて合計欄に出す", async () => {
  const key = await createKey("k2");
  const { app } = buildApp(key);
  const call = caller(app, await accessToken(key));
  await call("POST", "/api/setup", {
    payday: 25,
    defaultSalary: 50_000,
    lunchDailyAmount: 0,
    otherCycleAmount: 20_000,
    firstCycleOtherAmount: 20_000,
    balances: { main: 0, debit: 20_000, suica: 0, paypay: 0, cash: 0, cards: [] },
  });
  await call("PUT", "/api/categories", {
    categories: [{ id: null, name: "食費", budgetBoxId: 2, archived: false }],
  });
  await call("POST", "/api/expenses", { categoryId: 1, amount: 300, memo: "朝" });
  await call("POST", "/api/expenses", {
    categoryId: 1,
    amount: 2_000,
    pointsUsed: 500,
    memo: "旅行土産",
    fromSavings: true,
  });
  const res = await call("GET", "/api/statement?cycleId=1");
  expect(res.status).toBe(200);
  expect(StatementResponse.parse(res.body).markdown).toBe(`## 支出明細
- 2026-12-10 | 食費 | 朝 | 300円
- 2026-12-10 | 食費 | 旅行土産 | 2,000円（元 2,500円、ポイント 500、貯金から）

## カテゴリ別合計（貯金から出した分を除く）
- 食費：300円

## 合計
- 普段の支出：300円
- 貯金から出した額：2,000円
- 使った額の全部：2,300円`);
});
