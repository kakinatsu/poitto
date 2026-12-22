import { expect, it } from "vitest";
import { RecurringCostsMarkdownResponse } from "../../src/contract/recurring-cost";
import { useFreshDatabase } from "../integration/deps";
import { accessToken, createKey } from "./access-token";
import { buildApp, caller } from "./app";

useFreshDatabase();
it("認証済み GET で、保存した定期支出を並び順のまま、JST の今日の日付とともに取得する", async () => {
  const key = await createKey("k1");
  const { app } = buildApp(key);
  const call = caller(app, await accessToken(key));
  const path = "/api/recurring-costs/markdown";
  expect((await app.request(path)).status).toBe(401);
  expect(await call("GET", path)).toEqual({
    status: 409,
    body: { error: { type: "NotSetUp" } },
  });
  expect(
    (
      await call("POST", "/api/setup", {
        payday: 25,
        defaultSalary: 50_000,
        lunchDailyAmount: 0,
        otherCycleAmount: 20_000,
        firstCycleOtherAmount: 20_000,
        balances: { main: 0, debit: 20_000, suica: 0, paypay: 0, cash: 0, cards: [] },
      })
    ).status,
  ).toBe(201);
  const common = { id: null, costGroup: "living", chargeDay: 27, archived: false };
  expect(
    (
      await call("PUT", "/api/recurring-costs", {
        recurringCosts: [
          { ...common, name: "電気代", kind: "variable", referenceAmount: null },
          { ...common, name: "家賃", kind: "fixed", amount: 70_000 },
        ],
      })
    ).status,
  ).toBe(200);

  const response = await call("GET", path);
  expect(response.status).toBe(200);
  const { markdown } = RecurringCostsMarkdownResponse.parse(response.body);
  // 時計は 2026-12-10 08:00 JST（UTC では前日）
  expect(markdown).toContain("# 定期支出マスタ（2026-12-10 時点）");
  expect(markdown).toContain(
    "- 電気代 | 生活費 | 毎月変動 | 目安なし | 引き落とし日：毎月27日\n- 家賃 | 生活費 | 毎月定額 | 毎月 70,000円 | 引き落とし日：毎月27日\n",
  );
});
