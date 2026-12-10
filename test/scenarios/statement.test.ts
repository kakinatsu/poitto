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
        variableBudget: 20000,
        debitOpeningBalance: 20000,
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
            defaultPaymentKind: "debit",
            cycleLimit: null,
            countsTowardDailyCap: true,
            archived: false,
          },
        ],
      })
    ).status,
  ).toBe(200);
  for (const [paymentKind, amount, memo] of [
    ["debit", 300, "朝"],
    ["external", 200, "昼"],
  ]) {
    expect(
      (await call("POST", "/api/expenses", { categoryId: 1, paymentKind, amount, memo })).status,
    ).toBe(201);
  }
  await env.DB.exec(
    "INSERT INTO debit_top_ups (cycle_id,occurred_on,amount,memo,created_at,updated_at) VALUES (1,'2026-12-10',1000,'移動','2026-12-10','2026-12-10')",
  );
  const markdown = `## 支出明細
- 2026-12-10 | 食費 | 朝 | 300円
- 2026-12-10 | 食費 | 昼 | 200円

## カテゴリ別合計
- 食費：500円

総合計：500円

## 途中補充
- 2026-12-10 | 移動 | 1000円`;
  const current = await call("GET", path);
  expect(current.status).toBe(200);
  expect(StatementResponse.parse(current.body).markdown).toBe(markdown);
  await env.DB.batch([
    env.DB.prepare("UPDATE cycles SET closed_at='2026-12-10T01:00:00.000Z' WHERE id=1"),
    env.DB.prepare(
      "INSERT INTO cycles (started_at,debit_opening_balance,variable_budget) VALUES ('2026-12-10T01:00:00.000Z',20000,20000)",
    ),
    env.DB.prepare(
      "INSERT INTO settlements (cycle_id,status,current_step,salary,debit_actual_balance,debit_balance_change_count,external_recorded_total,external_actual,next_variable_budget,debit_spent,unrecorded_amount,main_surplus,variable_surplus,total_sweep,debit_refill,extra_repayment,savings,started_at,completed_at) VALUES (1,'completed',6,50000,20720,0,200,210,20000,280,-20,0,0,0,0,0,0,'2026-12-10','2026-12-10')",
    ),
    env.DB.prepare(
      "INSERT INTO expenses (cycle_id,occurred_on,category_id,amount,payment_kind,source,created_at,updated_at) VALUES (2,'2026-12-10',1,999,'debit','web','2026-12-10','2026-12-10')",
    ),
  ]);
  expect(await call("GET", path)).toEqual({
    status: 200,
    body: { markdown: `${markdown}\n\n## 調整分\n- 未記録分：-20円\n- 外部払い実績修正差額：10円` },
  });
});
