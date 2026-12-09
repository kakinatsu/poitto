import { beforeAll, describe, expect, it } from "vitest";
import { ErrorResponse } from "../../src/contract/error";
import { ListRecurringCostsResponse } from "../../src/contract/recurring-cost";
import { SettlementDraftResponse } from "../../src/contract/settlement-draft";
import { jst, useFreshDatabase } from "../integration/deps";
import { accessToken, createKey, type TestKey } from "./access-token";
import { buildApp, type Call, caller } from "./app";

useFreshDatabase();
let key: TestKey;
let token: string;
beforeAll(async () => {
  key = await createKey("draft");
  token = await accessToken(key);
});

const root = "/api/settlement/draft";
const record = async (call: Call, paymentKind: "debit" | "external", amount: number) => {
  const expense = await call("POST", "/api/expenses", {
    occurredOn: "2026-12-10",
    amount,
    categoryId: 1,
    paymentKind,
    memo: null,
  });
  expect(expense.status).toBe(201);
};

const setup = async () => {
  const { app, clock } = buildApp(key);
  const call = caller(app, token);
  expect(
    (
      await call("POST", "/api/setup", {
        defaultSalary: 250_000,
        payday: 25,
        variableBudget: 50_000,
        debitOpeningBalance: 20_000,
      })
    ).status,
  ).toBe(201);
  expect(
    (
      await call("PUT", "/api/categories", {
        categories: [
          {
            id: null,
            name: "食費",
            archived: false,
            defaultPaymentKind: "debit",
            countsTowardDailyCap: false,
            cycleLimit: null,
          },
        ],
      })
    ).status,
  ).toBe(200);
  return { call, clock };
};

const view = ({ status, body }: Awaited<ReturnType<Call>>) => {
  expect(status, JSON.stringify(body)).toBe(200);
  return SettlementDraftResponse.parse(body);
};

const fixed = (id: number | null, name: string, amount: number, archived = false) => ({
  id,
  name,
  amount,
  archived,
  costGroup: "living",
  kind: "fixed",
});
const preStart = (amount: number | null) => ({ kind: "pre_start", amount });
const fromMaster = (recurringCostId: number) => ({
  kind: "recurring_cost",
  recurringCostId,
  amount: { entry: "master" },
});
const manual = (recurringCostId: number, value: number) => ({
  kind: "recurring_cost",
  recurringCostId,
  amount: { entry: "manual", value },
});

describe("精算下書きの API（ローカル D1）", () => {
  it("認証・セットアップが必要。GET は作成せず、未作成なら 404", async () => {
    const { app } = buildApp(key);
    expect((await app.request(root)).status).toBe(401);
    const beforeSetup = await caller(app, token)("GET", root);
    expect(beforeSetup.status).toBe(409);
    expect(ErrorResponse.parse(beforeSetup.body).error).toEqual({ type: "NotSetUp" });
    const { call } = await setup();
    const missing = await call("GET", root);
    expect(missing.status).toBe(404);
    expect(ErrorResponse.parse(missing.body).error).toEqual({
      type: "NotFound",
      resource: "settlement_draft",
    });
    expect((await call("PUT", `${root}/steps/3`, { debitActualBalance: 0 })).status).toBe(404);
    expect((await call("POST", root, { extra: 1 })).status).toBe(400);
    expect((await call("GET", root)).status).toBe(404);
  });

  it("初回下書きは並行作成しても一つ。明示回答があるまで見込みは未準備で、0 円を保存できる", async () => {
    const { call, clock } = await setup();
    const pair = (await Promise.all([call("POST", root, {}), call("POST", root, {})])).map(view);
    expect(pair[0]).toEqual(pair[1]);
    expect(pair[0]?.currentStep).toBe(1);
    expect(pair[0]?.samePayPeriod).toBe(true);
    expect(pair[0]?.step2.lines).toEqual([
      { state: "unconfirmed", name: "使い始める前の利用分", source: { kind: "pre_start" } },
    ]);
    expect(pair[0]?.step1).toEqual({
      salary: null,
      defaultSalary: 250_000,
      extraIncome: 0,
      extraIncomeMemo: null,
    });
    const a = view(
      await call("PUT", `${root}/steps/1`, {
        salary: 250_000,
        extraIncome: 5_000,
        extraIncomeMemo: "臨時収入",
      }),
    );
    expect(a.currentStep).toBe(2);
    const b = view(await call("PUT", `${root}/steps/3`, { debitActualBalance: 19_000 }));
    expect(b.currentStep).toBe(4);
    const c = view(
      await call("PUT", `${root}/steps/4`, { recordedTotal: 0, externalActual: 9_000 }),
    );
    expect(c.currentStep).toBe(5);
    expect(c.preview).toEqual({
      kind: "not_ready",
      errors: [{ type: "CostLineUnconfirmed", name: "使い始める前の利用分" }],
    });
    expect((await call("PUT", `${root}/steps/2`, { lines: [] })).status).toBe(400);
    expect(
      (await call("PUT", `${root}/steps/2`, { lines: [preStart(null), preStart(0)] })).status,
    ).toBe(400);
    const d = view(await call("PUT", `${root}/steps/2`, { lines: [preStart(0)] }));
    expect(d.currentStep).toBe(5);
    expect(d.step2.lines[0]).toMatchObject({ state: "confirmed", amount: 0, edited: true });
    expect(d.preview).toMatchObject({
      kind: "ready",
      result: { unrecordedAmount: 1_000, debitRefill: 31_000 },
    });
    expect(view(await call("GET", root))).toEqual(d);
    expect(view(await call("POST", root, {}))).toEqual(d);
    clock.set(jst("2026-12-25T08:00"));
    expect(view(await call("GET", root)).samePayPeriod).toBe(false);
    expect((await call("PUT", `${root}/steps/5`, {})).status).toBe(400);
  });

  it("再開で未編集の既定値と新規項目を反映し、アーカイブ済みの手入力・臨時行は維持する", async () => {
    const { call } = await setup();
    const masters = "/api/recurring-costs";
    const initial = await call("PUT", masters, {
      recurringCosts: [
        fixed(null, "家賃", 70_000),
        fixed(null, "電気", 5_000),
        fixed(null, "通信", 3_000),
      ],
    });
    expect(initial.status).toBe(200);
    const [rent, electricity, internet] = ListRecurringCostsResponse.parse(
      initial.body,
    ).recurringCosts;
    if (!rent || !electricity || !internet) throw new Error("マスタがありません");
    view(await call("POST", root, {}));
    const saved = view(
      await call("PUT", `${root}/steps/2`, {
        lines: [
          fromMaster(rent.id),
          manual(electricity.id, 5_000),
          fromMaster(internet.id),
          { kind: "adhoc", name: "臨時", amount: 700 },
          preStart(0),
        ],
      }),
    );
    expect(saved.step2.lines[1]).toMatchObject({ amount: 5_000, edited: true });
    expect(
      (
        await call("PUT", masters, {
          recurringCosts: [
            fixed(rent.id, "新家賃", 80_000),
            fixed(electricity.id, "新電気", 6_000, true),
            fixed(internet.id, "通信", 3_000, true),
            fixed(null, "水道", 4_000),
          ],
        })
      ).status,
    ).toBe(200);
    const reopened = view(await call("GET", root));
    expect(reopened.step2.lines.map((line) => line.name)).toEqual([
      "新家賃",
      "電気",
      "臨時",
      "使い始める前の利用分",
      "水道",
    ]);
    expect(reopened.step2.lines[0]).toMatchObject({ amount: 80_000, edited: false });
    expect(reopened.step2.lines[1]).toEqual(saved.step2.lines[1]);
    expect(view(await call("POST", root, {}))).toEqual(reopened);
  });

  it("古い外部払い合計は 409。保存後の外部払い・デビット支出は、それぞれの入力だけを無効にする", async () => {
    const { call } = await setup();
    view(await call("POST", root, {}));
    await record(call, "external", 1_000);
    const conflict = await call("PUT", `${root}/steps/4`, {
      recordedTotal: 0,
      externalActual: 9_000,
    });
    expect(conflict.status).toBe(409);
    expect(ErrorResponse.parse(conflict.body).error).toEqual({
      type: "ExternalTotalChanged",
      latest: 1_000,
    });
    expect(view(await call("GET", root)).step4.confirmed).toBeNull();
    const pair = await Promise.all([
      call("PUT", `${root}/steps/4`, { recordedTotal: 1_000, externalActual: 150_000_000 }),
      call("PUT", `${root}/steps/3`, { debitActualBalance: 19_000 }),
    ]);
    for (const response of pair) view(response);
    const check = view(await call("GET", root));
    expect(check.step4).toEqual({
      recordedTotal: 1_000,
      byCategory: [{ categoryId: 1, total: 1_000 }],
      confirmed: { actual: 150_000_000, recordedTotal: 1_000, stale: false },
    });
    expect(check.step3.actualBalance).toEqual({ value: 19_000, stale: false });
    await record(call, "external", 500);
    const afterExternal = view(await call("GET", root));
    expect(afterExternal.step3.actualBalance?.stale).toBe(false);
    expect(afterExternal.step4.confirmed?.stale).toBe(true);
    await record(call, "debit", 700);
    const afterDebit = view(await call("GET", root));
    expect(afterDebit.step3.debitTheoreticalBalance).toBe(19_300);
    expect(afterDebit.step3.actualBalance?.stale).toBe(true);
    expect(afterDebit.preview).toMatchObject({
      kind: "not_ready",
      errors: expect.arrayContaining([
        { type: "DebitBalanceStale" },
        { type: "ExternalTotalChanged", latest: 1_500 },
      ]),
    });
  });
});

it("ステップ2の重複・送り忘れ・不明IDを拒んで保存せず、200行を順番どおりに保存できる", async () => {
  const { call } = await setup();
  const masters = viewMaster(
    await call("PUT", "/api/recurring-costs", { recurringCosts: [fixed(null, "家賃", 80_000)] }),
  );
  const rent = masters.recurringCosts[0];
  if (!rent) throw new Error("マスタがありません");
  const pending = view(await call("POST", root, {}));
  for (const lines of [[preStart(0)], [preStart(0), fromMaster(rent.id), fromMaster(rent.id)]]) {
    expect((await call("PUT", `${root}/steps/2`, { lines })).status).toBe(400);
  }
  const missing = await call("PUT", `${root}/steps/2`, {
    lines: [preStart(0), fromMaster(rent.id), manual(999, 0)],
  });
  expect(missing.status).toBe(404);
  expect(ErrorResponse.parse(missing.body).error).toEqual({
    type: "NotFound",
    resource: "recurring_cost",
  });
  expect(view(await call("GET", root))).toEqual(pending);
  const extras = Array.from({ length: 198 }, (_, index) => ({
    kind: "adhoc",
    name: `臨時${index}`,
    amount: index,
  }));
  const inputs = [...extras, preStart(0), manual(rent.id, 80_000)];
  expect(
    (await call("PUT", `${root}/steps/2`, { lines: [...inputs, ...extras.slice(0, 1)] })).status,
  ).toBe(400);
  const saved = view(await call("PUT", `${root}/steps/2`, { lines: inputs }));
  expect(saved.step2.lines).toHaveLength(200);
  expect(saved.step2.lines[52]).toMatchObject({ name: "臨時52", amount: 52 });
  expect(saved.step2.lines[199]).toMatchObject({ edited: true, amount: 80_000 });
  const resaved = view(
    await call("PUT", `${root}/steps/2`, {
      lines: [...extras, preStart(0), manual(rent.id, 85_000)],
    }),
  );
  expect(resaved.step2.lines[199]).toMatchObject({ edited: true, amount: 85_000 });
});

const viewMaster = ({ status, body }: Awaited<ReturnType<Call>>) => {
  expect(status).toBe(200);
  return ListRecurringCostsResponse.parse(body);
};
