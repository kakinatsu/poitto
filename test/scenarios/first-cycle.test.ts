import { expect, it } from "vitest";
import { useFreshDatabase } from "../integration/deps";
import { accessToken, createKey } from "./access-token";
import { buildApp, caller } from "./app";

useFreshDatabase();

it("GET /api/setup/first-cycle は、セットアップの前後どちらでも、サーバーの時計による JST の今日を返す", async () => {
  const key = await createKey("k1");
  const { app } = buildApp(key);
  const call = caller(app, await accessToken(key));
  const path = "/api/setup/first-cycle?payday=25";

  expect((await app.request(path)).status).toBe(401);
  for (const query of [
    "",
    "?payday=0",
    "?payday=32",
    "?payday=01",
    "?payday=25&today=2026-12-01",
  ]) {
    expect((await call("GET", `/api/setup/first-cycle${query}`)).status).toBe(400);
  }

  // buildApp の時計は 2026-12-10 08:00 JST（UTC では 12-09 23:00）。セットアップ前でも NotSetUp にならない
  expect(await call("GET", path)).toEqual({
    status: 200,
    body: { today: "2026-12-10", settlementTargetDate: "2026-12-28", days: 18 },
  });

  const body = {
    payday: 10,
    defaultSalary: 50000,
    lunchDailyAmount: 0,
    otherCycleAmount: 30000,
    firstCycleOtherAmount: 3000,
    balances: { main: 0, debit: 20000, suica: 0, paypay: 0, cash: 0, cards: [] },
  };
  // 合意した開始日は必須
  expect((await call("POST", "/api/setup", body)).status).toBe(400);
  // 12/9 に見た 5 問目（給料日 10 日 → 目安日 12/13）は、12/10 に届くと目安日が 1/13 に変わるので戻す
  expect(await call("POST", "/api/setup", { ...body, firstCycleStartedOn: "2026-12-09" })).toEqual({
    status: 409,
    body: { error: { type: "FirstCycleChanged" } },
  });

  expect(
    (
      await call("POST", "/api/setup", {
        payday: 25,
        defaultSalary: 50000,
        lunchDailyAmount: 0,
        otherCycleAmount: 30000,
        firstCycleOtherAmount: 18000,
        firstCycleStartedOn: "2026-12-10",
        balances: { main: 0, debit: 20000, suica: 0, paypay: 0, cash: 0, cards: [] },
      })
    ).status,
  ).toBe(201);
  expect(await call("GET", "/api/setup/first-cycle?payday=31")).toEqual({
    status: 200,
    body: { today: "2026-12-10", settlementTargetDate: "2027-01-03", days: 24 },
  });
});
