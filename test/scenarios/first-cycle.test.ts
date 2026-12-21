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
    body: { today: "2026-12-10", settlementTargetDate: "2026-12-28", days: 18, weekdays: 12 },
  });

  // 画面に見せた昼ごはんの額（前日に見た 600 円 × 平日 11 日）で保存する。今日の平日の数（12 日）で数え直さない
  const setUp = await call("POST", "/api/setup", {
    payday: 25,
    defaultSalary: 50000,
    lunchDailyAmount: 600,
    otherCycleAmount: 30000,
    firstCycleOtherAmount: 18000,
    firstCycleLunchAmount: 6600,
    balances: { main: 0, debit: 20000, suica: 0, paypay: 0, cash: 0, cards: [] },
  });
  expect(setUp.status).toBe(201);
  expect(setUp.body).toMatchObject({
    cycle: {
      boxes: [
        { kind: "weekday", dailyAmount: 600, cycleAmount: 6600 },
        { kind: "period", cycleAmount: 18000 },
      ],
    },
  });
  expect(await call("GET", "/api/setup/first-cycle?payday=31")).toEqual({
    status: 200,
    body: { today: "2026-12-10", settlementTargetDate: "2027-01-03", days: 24, weekdays: 16 },
  });
});
