import { env } from "cloudflare:workers";
import { expect, it, vi } from "vitest";
import { GetSettingsResponse } from "../../src/contract/settings";
import type { PushSender } from "../../src/usecase/ports";
import { sendReminders } from "../../src/usecase/reminder/send-reminders";
import { buildDeps, jst, useFreshDatabase } from "../integration/deps";
import { accessToken, createKey } from "./access-token";
import { buildApp, caller } from "./app";

useFreshDatabase();

it("HTTP 購読操作と設定の変更を次の通知判定に反映する", async () => {
  const key = await createKey("reminders");
  const { app } = buildApp(key);
  const call = caller(app, await accessToken(key));
  const path = "/api/push-subscriptions";
  const endpoint = "https://push.example.invalid/a";
  const subscription = { endpoint, keys: { p256dh: "abc", auth: "xyz" } };
  const deps = buildDeps(jst("2026-12-28T00:00"));
  const send = vi.fn<PushSender>().mockResolvedValue("sent");
  const run = () => sendReminders({ ...deps, send });
  expect((await run()).isOk()).toBe(true);
  expect((await call("POST", path, subscription)).status).toBe(409);
  expect((await call("DELETE", path, { endpoint })).status).toBe(409);
  expect(
    (
      await call("POST", "/api/setup", {
        payday: 25,
        defaultSalary: 1000,
        lunchDailyAmount: 0,
        otherCycleAmount: 200,
        firstCycleOtherAmount: 200,
        firstCycleStartedOn: "2026-12-10",
        balances: {
          main: 0,
          debit: 300,
          suica: 0,
          paypay: 0,
          cash: 0,
          cards: [],
        },
      })
    ).status,
  ).toBe(201);
  expect(
    (await call("POST", path, { ...subscription, endpoint: "http://example.invalid" })).status,
  ).toBe(400);
  expect((await call("DELETE", path, {})).status).toBe(400);
  expect((await call("POST", path, subscription)).status).toBe(204);
  const updated = { endpoint, keys: { ...subscription.keys, auth: "new" } };
  expect((await call("POST", path, updated)).status).toBe(204);
  expect(await deps.reminders.list()).toEqual([updated]);
  await run();
  expect(send).not.toHaveBeenCalled();
  const settings = GetSettingsResponse.parse((await call("GET", "/api/settings")).body);
  const change = (offset: number) =>
    call("PUT", "/api/settings", { ...settings, pushEnabled: true, reminderOffsetDays: offset });
  expect((await change(4)).status).toBe(200);
  await run();
  expect(send).not.toHaveBeenCalled();
  expect((await change(3)).status).toBe(200);
  await run();
  expect(send.mock.calls).toEqual([[updated, "精算の目安日です。"]]);
  deps.clock.set(jst("2026-12-29T00:00"));
  send.mockRejectedValueOnce(new Error("模擬送信失敗"));
  expect((await run()).isErr()).toBe(true);
  expect(await deps.reminders.list()).toEqual([updated]);
  send.mockResolvedValueOnce("expired");
  await run();
  expect(send).toHaveBeenLastCalledWith(updated, "昨日の振り返りをしましょう。");
  expect(await deps.reminders.list()).toEqual([]);
  await call("POST", path, subscription);
  expect((await call("DELETE", path, { endpoint })).status).toBe(204);
  expect(await deps.reminders.list()).toEqual([]);
});

it("暦の上限で次の給料日が範囲外なら送らない", async () => {
  const key = await createKey("calendar");
  const { app, clock } = buildApp(key);
  const call = caller(app, await accessToken(key));
  clock.set(jst("9999-12-10T09:00"));
  expect(
    (
      await call("POST", "/api/setup", {
        payday: 25,
        defaultSalary: 1000,
        lunchDailyAmount: 0,
        otherCycleAmount: 200,
        firstCycleOtherAmount: 200,
        firstCycleStartedOn: "9999-12-10",
        balances: {
          main: 0,
          debit: 300,
          suica: 0,
          paypay: 0,
          cash: 0,
          cards: [],
        },
      })
    ).status,
  ).toBe(201);
  const settings = GetSettingsResponse.parse((await call("GET", "/api/settings")).body);
  expect((await call("PUT", "/api/settings", { ...settings, pushEnabled: true })).status).toBe(200);
  await env.DB.prepare("UPDATE cycles SET started_at = '9999-12-26T00:00:00.000Z'").run();
  const at = jst("9999-12-31T09:00");
  clock.set(at);
  const send = vi.fn<PushSender>();
  expect((await sendReminders({ ...buildDeps(at), send })).isOk()).toBe(true);
  expect(send).not.toHaveBeenCalled();
});
