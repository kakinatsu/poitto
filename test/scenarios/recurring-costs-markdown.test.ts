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
          {
            ...common,
            name: "年額ソフト",
            costGroup: "subscription",
            kind: "annual_reserve",
            chargeAmount: 12_000,
            intervalMonths: 12,
            renewalMonth: 6,
            renewalYear: null,
          },
          {
            ...common,
            name: "水道代",
            kind: "annual_reserve",
            chargeAmount: 8_000,
            intervalMonths: 2,
            renewalMonth: 1,
            renewalYear: null,
            chargeDay: 20,
          },
          {
            ...common,
            name: "車検",
            costGroup: "other",
            kind: "annual_reserve",
            chargeAmount: 96_000,
            intervalMonths: 24,
            renewalMonth: 3,
            renewalYear: 2028,
            chargeDay: 15,
          },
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
    "- まとめ払い：決まった間隔（2〜60か月ごと）で1回分をまとめて支払い、毎月均して積み立てます。",
  );
  expect(markdown).toContain(
    [
      "- 電気代 | 生活費 | 毎月変動 | 目安なし | 引き落とし日：毎月27日",
      "- 家賃 | 生活費 | 毎月定額 | 毎月 70,000円 | 引き落とし日：毎月27日",
      "- 年額ソフト | サブスク | 年払い | 年額 12,000円 | 引き落とし日：毎年6月27日",
      "- 水道代 | 生活費 | まとめ払い | 2か月ごとに 8,000円 | 引き落とし日：次は2027年1月20日",
      "- 車検 | その他 | まとめ払い | 24か月ごとに 96,000円 | 引き落とし日：次は2028年3月15日",
    ].join("\n"),
  );
  expect(markdown).toContain("- 年払いの合計（1年分）：12,000円");
  expect(markdown).toContain("- まとめ払いの積立の合計（1か月分）：8,000円");
});
