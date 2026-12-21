// GET /api/setup/first-cycle（初回セットアップ 5 問目の日割りの初期値用、要件 §5.9・ui-design §6.1）。
// 今日はサーバーの時計で決まり、JST の暦日になること。期間が POST /api/setup の初回サイクルと一致すること
import { describe, expect, it } from "vitest";
import { jst, useFreshDatabase } from "../integration/deps";
import { accessToken, createKey } from "./access-token";
import { buildApp, caller } from "./app";

useFreshDatabase();

const setup = async () => {
  const key = await createKey("k1");
  const { app, clock } = buildApp(key);
  return { app, clock, call: caller(app, await accessToken(key)) };
};

const ok = (today: string, settlementTargetDate: string, days: number) => ({
  status: 200,
  body: { today, settlementTargetDate, days },
});

describe("GET /api/setup/first-cycle", () => {
  it("固定した時計の日付を今日として返し、次の給料日 ＋ 3 日を精算目安日にする", async () => {
    const { call, clock } = await setup();
    clock.set(jst("2026-12-10T08:00"));
    // 12 月 25 日 ＋ 3 日 ＝ 12 月 28 日。12 月 10 日から 12 月 27 日までの 18 日
    expect(await call("GET", "/api/setup/first-cycle?payday=25")).toEqual(
      ok("2026-12-10", "2026-12-28", 18),
    );
  });

  it("UTC では前日にあたる JST 00:30 でも、JST の日付を今日にする", async () => {
    const { call, clock } = await setup();
    clock.set(jst("2026-12-10T00:30")); // 2026-12-09T15:30Z
    expect(await call("GET", "/api/setup/first-cycle?payday=25")).toEqual(
      ok("2026-12-10", "2026-12-28", 18),
    );
  });

  it("給料日の当日は、翌月の給料日を使う", async () => {
    const { call, clock } = await setup();
    clock.set(jst("2026-12-25T09:00"));
    expect(await call("GET", "/api/setup/first-cycle?payday=25")).toEqual(
      ok("2026-12-25", "2027-01-28", 34),
    );
  });

  it("その月に無い給料日は月末に丸める（31 日給料日の 2 月）", async () => {
    const { call, clock } = await setup();
    clock.set(jst("2027-02-10T09:00"));
    // 2 月 28 日 ＋ 3 日 ＝ 3 月 3 日
    expect(await call("GET", "/api/setup/first-cycle?payday=31")).toEqual(
      ok("2027-02-10", "2027-03-03", 21),
    );
  });

  it("12 月から翌年 1 月をまたぐ", async () => {
    const { call, clock } = await setup();
    clock.set(jst("2026-12-31T23:59"));
    expect(await call("GET", "/api/setup/first-cycle?payday=10")).toEqual(
      ok("2026-12-31", "2027-01-13", 13),
    );
  });

  it("返す期間は、同じ時刻に POST /api/setup が作る初回サイクルの精算目安日と一致する", async () => {
    const { call, clock } = await setup();
    clock.set(jst("2026-12-10T08:00"));
    const preview = await call("GET", "/api/setup/first-cycle?payday=25");
    expect(
      (
        await call("POST", "/api/setup", {
          payday: 25,
          defaultSalary: 0,
          lunchDailyAmount: 0,
          otherCycleAmount: 0,
          firstCycleOtherAmount: 0,
          balances: { main: 0, debit: 0, suica: 0, paypay: 0, cash: 0, cards: [] },
        })
      ).status,
    ).toBe(201);
    const dashboard = await call("GET", "/api/dashboard");
    expect(dashboard.body).toMatchObject({
      today: "2026-12-10",
      settlementTargetDate: "2026-12-28",
    });
    expect(preview).toEqual(ok("2026-12-10", "2026-12-28", 18));
    // セットアップの後も読める（読み取りだけで、状態を変えない）
    expect(await call("GET", "/api/setup/first-cycle?payday=25")).toEqual(preview);
  });

  it("給料日が無い・範囲の外なら 400、Access の JWT が無ければ 401", async () => {
    const { app, call } = await setup();
    expect((await call("GET", "/api/setup/first-cycle")).status).toBe(400);
    expect((await call("GET", "/api/setup/first-cycle?payday=32")).status).toBe(400);
    expect((await call("GET", "/api/setup/first-cycle?payday=025")).status).toBe(400);
    expect((await app.request("/api/setup/first-cycle?payday=25")).status).toBe(401);
  });

  it("暦の範囲の外（9999 年 12 月の給料日の後）は 500", async () => {
    const { call, clock } = await setup();
    clock.set(jst("9999-12-26T09:00"));
    expect(await call("GET", "/api/setup/first-cycle?payday=25")).toEqual({
      status: 500,
      body: { error: { type: "InternalError" } },
    });
  });
});
