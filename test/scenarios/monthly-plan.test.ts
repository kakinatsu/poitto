import { beforeAll, describe, expect, it } from "vitest";
import { ListBudgetBoxesResponse } from "../../src/contract/budget-box";
import { GetDashboardResponse } from "../../src/contract/dashboard";
import { ErrorResponse } from "../../src/contract/error";
import { GetPlanResponse, PreviewPlanResponse, UpdatePlanResponse } from "../../src/contract/plan";
import { GetSettingsResponse } from "../../src/contract/settings";
import { jst, useFreshDatabase } from "../integration/deps";
import { accessToken, createKey, type TestKey } from "./access-token";
import { buildApp, caller } from "./app";

useFreshDatabase();

let key: TestKey;
let token: string;
beforeAll(async () => {
  key = await createKey("monthly-plan");
  token = await accessToken(key);
});

const startApp = async () => {
  const { app, clock } = buildApp(key);
  clock.set(jst("2026-12-28T09:00"));
  const call = caller(app, token);
  const setup = await call("POST", "/api/setup", {
    defaultSalary: 250_000,
    payday: 25,
    lunchDailyAmount: 600,
    otherCycleAmount: 38_000,
    firstCycleOtherAmount: 20_000,
    balances: {
      main: 100_000,
      debit: 20_000,
      suica: 0,
      paypay: 0,
      cash: 0,
      cards: [{ name: "楽天カード", unpaid: 0 }],
    },
  });
  expect(setup.status).toBe(201);
  clock.set(jst("2026-12-30T09:00"));
  return { call, clock };
};

describe("1か月の計画の HTTP API（GET /api/plan, POST /api/plan/preview, PUT /api/plan）", () => {
  it("Access が必要で、初回セットアップ前は 409 NotSetUp", async () => {
    const { app } = buildApp(key);
    expect((await app.request("/api/plan")).status).toBe(401);

    const call = caller(app, token);
    const get = await call("GET", "/api/plan");
    expect(get.status).toBe(409);
    expect(ErrorResponse.parse(get.body).error.type).toBe("NotSetUp");

    const preview = await call("POST", "/api/plan/preview", {
      defaultSalary: 250_000,
      budgetBoxes: [],
    });
    expect(preview.status).toBe(409);
    expect(ErrorResponse.parse(preview.body).error.type).toBe("NotSetUp");

    const put = await call("PUT", "/api/plan", {
      defaultSalary: 250_000,
      budgetBoxes: [],
    });
    expect(put.status).toBe(409);
    expect(ErrorResponse.parse(put.body).error.type).toBe("NotSetUp");
  });

  it("POST /api/plan/preview で給料と枠の額は変わらず、PUT /api/plan の失敗時もどちらも変わらない", async () => {
    const { call } = await startApp();

    // 定期支出（毎月定額・年払い・毎月変動・目安なし毎月変動・不定期・アーカイブ済み）を登録
    const putCosts = await call("PUT", "/api/recurring-costs", {
      recurringCosts: [
        {
          id: null,
          name: "家賃",
          costGroup: "living",
          chargeDay: 27,
          archived: false,
          kind: "fixed",
          amount: 133_000,
        },
        {
          id: null,
          name: "年払い",
          costGroup: "subscription",
          chargeDay: 10,
          archived: false,
          kind: "annual_reserve",
          chargeAmount: 60_000,
          intervalMonths: 12,
          renewalMonth: 2,
          renewalYear: null,
        },
        {
          id: null,
          name: "電気代",
          costGroup: "living",
          chargeDay: 15,
          archived: false,
          kind: "variable",
          referenceAmount: 12_000,
        },
        {
          id: null,
          name: "ガス代",
          costGroup: "living",
          chargeDay: 15,
          archived: false,
          kind: "variable",
          referenceAmount: null,
        },
        {
          id: null,
          name: "水道代",
          costGroup: "living",
          chargeDay: 20,
          archived: false,
          kind: "occasional",
          referenceAmount: 8_000,
        },
        {
          id: null,
          name: "旧家賃",
          costGroup: "living",
          chargeDay: 27,
          archived: true,
          kind: "fixed",
          amount: 90_000,
        },
      ],
    });
    expect(putCosts.status).toBe(200);

    // 確定済み精算がないときは previousActual === null
    const initialRes = await call("GET", "/api/plan");
    expect(initialRes.status).toBe(200);
    const initial = GetPlanResponse.parse(initialRes.body);
    expect(initial.previousActual).toBeNull();
    expect(initial.period).toEqual({ start: "2027-01-28", end: "2027-02-27", weekdays: 20 });
    expect(initial.recurringCosts).toEqual({
      total: 150_000,
      includedCount: 4,
      unestimatedVariables: [{ id: 4, name: "ガス代" }],
      occasional: [{ id: 5, name: "水道代", referenceAmount: 8_000 }],
    });
    expect(initial.surplus).toBe(50_000);

    // POST /api/plan/preview：計算結果は変わるが、保存済みの値は一切変わらない
    const previewRes = await call("POST", "/api/plan/preview", {
      defaultSalary: 260_000,
      budgetBoxes: [
        { id: 1, amount: 500 },
        { id: 2, amount: 90_000 },
      ],
    });
    expect(previewRes.status).toBe(200);
    const preview = PreviewPlanResponse.parse(previewRes.body);
    expect(preview.salary).toBe(260_000);
    expect(preview.surplus).toBe(260_000 - 150_000 - 10_000 - 90_000);

    expect(GetSettingsResponse.parse((await call("GET", "/api/settings")).body).defaultSalary).toBe(
      250_000,
    );
    expect(
      ListBudgetBoxesResponse.parse((await call("GET", "/api/budget-boxes")).body).budgetBoxes,
    ).toEqual([
      { id: 1, kind: "weekday", name: "昼ごはん", dailyAmount: 600 },
      { id: 2, kind: "period", name: "それ以外", cycleAmount: 38_000 },
    ]);

    // PUT /api/plan が失敗（未知の枠 ID）したとき、給料も枠の額も変わらない
    const failedPut = await call("PUT", "/api/plan", {
      defaultSalary: 300_000,
      budgetBoxes: [
        { id: 1, amount: 900 },
        { id: 999, amount: 50_000 },
      ],
    });
    expect(failedPut.status).toBe(400);
    expect(ErrorResponse.parse(failedPut.body).error.type).toBe("InvalidRequest");
    expect(GetSettingsResponse.parse((await call("GET", "/api/settings")).body).defaultSalary).toBe(
      250_000,
    );
    expect(
      ListBudgetBoxesResponse.parse((await call("GET", "/api/budget-boxes")).body).budgetBoxes,
    ).toEqual([
      { id: 1, kind: "weekday", name: "昼ごはん", dailyAmount: 600 },
      { id: 2, kind: "period", name: "それ以外", cycleAmount: 38_000 },
    ]);

    // PUT /api/plan が成功すると給料と枠の額がまとめて保存され、進行中サイクルの枠は変わらない
    const beforeDashboard = GetDashboardResponse.parse((await call("GET", "/api/dashboard")).body);
    const savedRes = await call("PUT", "/api/plan", {
      defaultSalary: 270_000,
      budgetBoxes: [
        { id: 1, amount: 700 },
        { id: 2, amount: 30_000 },
      ],
    });
    expect(savedRes.status).toBe(200);
    const saved = UpdatePlanResponse.parse(savedRes.body);
    expect(saved.salary).toBe(270_000);
    expect(saved.surplus).toBe(270_000 - 150_000 - 14_000 - 30_000);

    expect(GetSettingsResponse.parse((await call("GET", "/api/settings")).body).defaultSalary).toBe(
      270_000,
    );
    expect(
      ListBudgetBoxesResponse.parse((await call("GET", "/api/budget-boxes")).body).budgetBoxes,
    ).toEqual([
      { id: 1, kind: "weekday", name: "昼ごはん", dailyAmount: 700 },
      { id: 2, kind: "period", name: "それ以外", cycleAmount: 30_000 },
    ]);
    const afterDashboard = GetDashboardResponse.parse((await call("GET", "/api/dashboard")).body);
    expect(afterDashboard.boxes).toEqual(beforeDashboard.boxes);
  });

  it("前回の実績から臨時収入・臨時固定費・貯金から出した額を除き、発生した不定期を含め、記録漏れを足す", async () => {
    const { call, clock } = await startApp();
    // サイクル開始：2026-12-28、カテゴリ・定期支出を登録
    expect(
      (
        await call("PUT", "/api/categories", {
          categories: [
            { id: null, name: "昼ごはん", budgetBoxId: 1, archived: false },
            { id: null, name: "生活費", budgetBoxId: 2, archived: false },
          ],
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call("PUT", "/api/recurring-costs", {
          recurringCosts: [
            {
              id: null,
              name: "家賃",
              costGroup: "living",
              chargeDay: 27,
              archived: false,
              kind: "fixed",
              amount: 133_000,
            },
            {
              id: null,
              name: "水道代",
              costGroup: "living",
              chargeDay: 20,
              archived: false,
              kind: "occasional",
              referenceAmount: 8_000,
            },
          ],
        })
      ).status,
    ).toBe(200);

    // 支出を記録：通常 30,000円、貯金から出す 5,000円、ポイントのみ 1,000pt（amount: 0）
    expect(
      (
        await call("POST", "/api/expenses", {
          occurredOn: "2026-12-30",
          amount: 30_000,
          pointsUsed: 0,
          categoryId: 2,
          memo: "買い物",
          fromSavings: false,
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await call("POST", "/api/expenses", {
          occurredOn: "2026-12-30",
          amount: 5_000,
          pointsUsed: 0,
          categoryId: 2,
          memo: "ご褒美",
          fromSavings: true,
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await call("POST", "/api/expenses", {
          occurredOn: "2026-12-30",
          amount: 0,
          pointsUsed: 1_000,
          categoryId: 1,
          memo: "ポイント昼食",
          fromSavings: false,
        })
      ).status,
    ).toBe(201);

    // 精算日（2027-01-28）に進めて精算を確定する
    clock.set(jst("2027-01-28T10:00"));
    expect((await call("POST", "/api/settlement/draft", {})).status).toBe(200);
    // Step 1：給料 248,000円 ＋ 臨時収入 30,000円（臨時収入は前回の実績に含めない）
    expect(
      (
        await call("PUT", "/api/settlement/draft/steps/1", {
          salary: 248_000,
          extraIncome: 30_000,
          extraIncomeMemo: "ボーナス",
        })
      ).status,
    ).toBe(200);
    // Step 2：家賃 133,000円、発生した不定期（水道代）8,000円、臨時固定費 20,000円（臨時固定費は除く）
    expect(
      (
        await call("PUT", "/api/settlement/draft/steps/2", {
          lines: [
            { kind: "recurring_cost", recurringCostId: 1, amount: { entry: "master" } },
            {
              kind: "recurring_cost",
              recurringCostId: 2,
              amount: { entry: "manual", value: 8_000 },
            },
            { kind: "adhoc", name: "家具", amount: 20_000 },
          ],
        })
      ).status,
    ).toBe(200);
    // Step 3：見込み正味残高を計算して、記録漏れ 2,200円 が出る残高を入力する
    // 開始残高 120,000 + 給料 248,000 + 臨時収入 30,000 - 引き落とし済み(家賃 133,000 + 水道代 8,000 + 家具 20,000 = 161,000) - 支出合計 35,000 = 202,000
    // 正味残高 199,800 を入れれば記録漏れ = 202,000 - 199,800 = 2,200円！
    expect(
      (
        await call("PUT", "/api/settlement/draft/steps/3", {
          main: 179_800,
          debit: 20_000,
          suica: 0,
          paypay: 0,
          cash: 0,
          cards: [{ cardId: 1, unpaid: 0 }],
          unreflectedCostIds: [],
        })
      ).status,
    ).toBe(200);
    const completed = await call("POST", "/api/settlement/draft/complete", {
      acknowledged: { lowVariable: false, samePayPeriod: false, unrecorded: true },
    });
    expect(completed.status).toBe(200);

    const planRes = await call("GET", "/api/plan");
    expect(planRes.status).toBe(200);
    const plan = GetPlanResponse.parse(planRes.body);
    expect(plan.previousActual).toEqual({
      startedOn: "2026-12-28",
      completedOn: "2027-01-28",
      salary: 248_000,
      recurringCostTotal: 141_000, // 133,000 + 8,000（臨時固定費 20,000 は除く）
      variableTotal: 32_200, // 支出合計 35,000 − 貯金から出した額 5,000 ＋ 記録漏れ 2,200
    });
  });
});
