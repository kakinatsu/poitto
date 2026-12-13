import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { ErrorResponse } from "../../src/contract/error";
import { Expense } from "../../src/contract/expense";
import { ListRecurringCostsResponse } from "../../src/contract/recurring-cost";
import { SettlementDraftResponse } from "../../src/contract/settlement-draft";
import { DebitTopUp } from "../../src/contract/top-up";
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

describe("明細操作からダッシュボードと精算下書きまで", () => {
  it("既存行の登録時刻を UTC で返し、編集後も保持する", async () => {
    const { call } = await setup();
    await env.DB.exec(
      "INSERT INTO expenses (id,cycle_id,occurred_on,amount,category_id,payment_kind,source,created_at,updated_at) VALUES (30,1,'2026-12-10',100,1,'debit','web','2026-12-10T09:00:00Z','2026-12-10T09:00:00Z')",
    );
    await env.DB.exec(
      "INSERT INTO debit_top_ups (id,cycle_id,occurred_on,amount,created_at,updated_at) VALUES (3,1,'2026-12-10',500,'2026-12-10T21:00:00.000Z','2026-12-10T21:00:00.000Z')",
    );
    for (const [route, key, id, createdAt] of [
      ["expenses", "expenses", 30, "2026-12-10T09:00:00.000Z"],
      ["top-ups", "topUps", 3, "2026-12-10T21:00:00.000Z"],
    ] as const) {
      const path = `/api/${route}`;
      const row = { id, occurredOn: "2026-12-10", createdAt };
      expect((await call("GET", path)).body).toMatchObject({ [key]: [row] });
      expect((await call("PATCH", `${path}/${id}`, { memo: "編集" })).body).toMatchObject({
        ...row,
        memo: "編集",
      });
      expect((await call("GET", path)).body).toMatchObject({ [key]: [{ ...row, memo: "編集" }] });
    }
  });
  it.each(["debit", "external"] as const)(
    "%s 支出の修正と削除で対応する照合だけが陳腐化する",
    async (paymentKind) => {
      const { call } = await setup();
      const res = await call("POST", "/api/expenses", {
        categoryId: 1,
        paymentKind,
        amount: 100,
        memo: "記録",
      });
      expect(res.status).toBe(201);
      const { id } = Expense.parse(res.body);
      const path = `/api/expenses/${id}`;
      view(await call("POST", root, {}));
      const save = async (amount: number) => {
        view(await call("PUT", `${root}/steps/3`, { debitActualBalance: 19000 }));
        view(
          await call("PUT", `${root}/steps/4`, {
            recordedTotal: paymentKind === "external" ? amount : 0,
            externalActual: 0,
          }),
        );
      };
      const verify = async (amount: number) => {
        const draft = view(await call("GET", root));
        expect(draft.step3.actualBalance?.stale).toBe(paymentKind === "debit");
        expect(draft.step4.confirmed?.stale).toBe(paymentKind === "external");
        expect((await call("GET", "/api/dashboard")).body).toMatchObject({
          spendableRemaining: 20_000 - amount,
          debitTheoreticalBalance: 20000 - (paymentKind === "debit" ? amount : 0),
          external: { total: paymentKind === "external" ? amount : 0 },
        });
      };
      await save(100);
      const edited = await call("PATCH", path, { amount: 150 });
      expect(edited.status).toBe(200);
      expect(edited.body).toMatchObject({ id, amount: 150, memo: "記録", paymentKind });
      expect((await call("GET", "/api/expenses")).body).toEqual({ expenses: [edited.body] });
      await verify(150);
      await save(150);
      expect((await call("DELETE", path)).status).toBe(204);
      await verify(0);
      expect((await call("GET", "/api/expenses")).body).toEqual({ expenses: [] });
      for (const result of [await call("PATCH", path, { amount: 1 }), await call("DELETE", path)])
        expect(result).toEqual({
          status: 404,
          body: { error: { type: "NotFound", resource: "expense" } },
        });
    },
  );
  it("途中補充を一覧・修正・削除して理論残高に反映する", async () => {
    const { call } = await setup();
    const created = await call("POST", "/api/top-ups", { amount: 100, memo: "入金" });
    expect(created.status).toBe(201);
    const item = DebitTopUp.parse(created.body);
    const path = `/api/top-ups/${item.id}`;
    expect(item.occurredOn).toBe("2026-12-10");
    expect((await call("GET", "/api/top-ups")).body).toEqual({ topUps: [item] });
    expect((await call("PATCH", path, { amount: 150, memo: "" })).body).toEqual({
      ...item,
      amount: 150,
      memo: null,
    });
    expect((await call("GET", "/api/dashboard")).body).toMatchObject({
      debitTheoreticalBalance: 20150,
      spendableRemaining: 20_000,
    });
    expect((await call("DELETE", path)).status).toBe(204);
    expect((await call("GET", "/api/dashboard")).body).toMatchObject({
      debitTheoreticalBalance: 20000,
    });
    for (const result of [await call("PATCH", path, { amount: 1 }), await call("DELETE", path)])
      expect(result).toEqual({
        status: 404,
        body: { error: { type: "NotFound", resource: "top_up" } },
      });
  });
  it("閉じたサイクルの明細を一覧と編集対象から除く", async () => {
    const { call } = await setup();
    const expense = Expense.parse(
      (await call("POST", "/api/expenses", { categoryId: 1, amount: 100 })).body,
    );
    const topUp = DebitTopUp.parse((await call("POST", "/api/top-ups", { amount: 100 })).body);
    await env.DB.batch([
      env.DB.prepare("UPDATE cycles SET closed_at='2026-12-10T00:00:00.000Z' WHERE id=1"),
      env.DB.prepare(
        "INSERT INTO cycles (started_at,debit_opening_balance,variable_budget) VALUES ('2026-12-10T00:00:00.000Z',0,0)",
      ),
    ]);
    for (const [base, id, field, resource] of [
      ["expenses", expense.id, "expenses", "expense"],
      ["top-ups", topUp.id, "topUps", "top_up"],
    ] as const) {
      expect((await call("GET", `/api/${base}`)).body).toEqual({ [field]: [] });
      const path = `/api/${base}/${id}`;
      for (const result of [await call("PATCH", path, { amount: 1 }), await call("DELETE", path)])
        expect(result).toEqual({ status: 404, body: { error: { type: "NotFound", resource } } });
    }
  });
});
