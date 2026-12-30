import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { ErrorResponse } from "../../src/contract/error";
import { RecordExpenseResponse } from "../../src/contract/expense";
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
const record = async (call: Call, amount: number, pointsUsed = 0) => {
  const expense = await call("POST", "/api/expenses", {
    occurredOn: "2026-12-10",
    amount,
    pointsUsed,
    categoryId: 1,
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
        lunchDailyAmount: 0,
        otherCycleAmount: 50_000,
        firstCycleOtherAmount: 20_000,
        balances: {
          main: 100_000,
          debit: 20_000,
          suica: 0,
          paypay: 0,
          cash: 0,
          cards: [{ name: "Aカード", unpaid: 0 }],
        },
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
            budgetBoxId: 2,
            archived: false,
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

const balances = (
  debit = 19_000,
  cards: readonly { readonly cardId: number; readonly unpaid: number }[] = [
    { cardId: 1, unpaid: 0 },
  ],
  main = 100_000,
  unreflectedCostIds: readonly number[] = [],
) => ({
  main,
  debit,
  suica: 0,
  paypay: 0,
  cash: 0,
  cards,
  unreflectedCostIds,
});

const fixed = (id: number | null, name: string, amount: number, archived = false) => ({
  id,
  name,
  amount,
  archived,
  costGroup: "living",
  kind: "fixed",
  chargeDay: 25,
});
const variable = (
  id: number | null,
  name: string,
  referenceAmount: number | null = null,
  archived = false,
) => ({
  id,
  name,
  referenceAmount,
  archived,
  costGroup: "living",
  kind: "variable",
  chargeDay: 25,
});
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
    expect((await call("PUT", `${root}/steps/3`, balances(0))).status).toBe(404);
    expect((await call("POST", root, { extra: 1 })).status).toBe(400);
    expect((await call("GET", root)).status).toBe(404);
  });

  it("初回下書きは並行作成しても一つ。明示回答があるまで見込みは未準備で、0 円を保存できる", async () => {
    const { call, clock } = await setup();
    const created = viewMaster(
      await call("PUT", "/api/recurring-costs", { recurringCosts: [variable(null, "電気")] }),
    );
    const electricity = created.recurringCosts[0];
    if (!electricity) throw new Error("マスタがありません");
    const pair = (await Promise.all([call("POST", root, {}), call("POST", root, {})])).map(view);
    expect(pair[0]).toEqual(pair[1]);
    expect(pair[0]?.currentStep).toBe(1);
    expect(pair[0]?.samePayPeriod).toBe(true);
    expect(pair[0]?.step2.lines).toEqual([
      {
        state: "unconfirmed",
        name: "電気",
        source: {
          kind: "recurring_cost",
          recurringCostId: electricity.id,
          ruleKind: "variable",
          chargeDay: 25,
          costGroup: "living",
        },
      },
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
    const b = view(await call("PUT", `${root}/steps/3`, balances(19_000)));
    expect(b.currentStep).toBe(4);
    expect(b.preview).toEqual({
      kind: "not_ready",
      errors: [{ type: "CostLineUnconfirmed", name: "電気" }],
    });
    expect((await call("PUT", `${root}/steps/2`, { lines: [] })).status).toBe(400);
    expect(
      (
        await call("PUT", `${root}/steps/2`, {
          lines: [fromMaster(electricity.id), manual(electricity.id, 0)],
        })
      ).status,
    ).toBe(400);
    const d = view(await call("PUT", `${root}/steps/2`, { lines: [manual(electricity.id, 0)] }));
    expect(d.currentStep).toBe(4);
    expect(d.step2.lines[0]).toMatchObject({ state: "confirmed", amount: 0, edited: true });
    expect(d.preview).toMatchObject({
      kind: "ready",
      result: { unrecordedAmount: 256_000, debitRefill: 31_000 },
    });
    expect(view(await call("GET", root))).toEqual(d);
    expect(view(await call("POST", root, {}))).toEqual(d);
    clock.set(jst("2026-12-25T08:00"));
    expect(view(await call("GET", root)).samePayPeriod).toBe(false);
    expect((await call("PUT", `${root}/steps/4`, {})).status).toBe(400);
  });

  it("引き落とし日を過ぎたばかりの定期支出を並べ、「まだ」と選んだ分を残高から引いて計算する", async () => {
    const { call, clock } = await setup();
    const masters = viewMaster(
      await call("PUT", "/api/recurring-costs", {
        recurringCosts: [
          { ...fixed(null, "家賃", 70_000), chargeDay: 15 },
          { ...fixed(null, "奨学金", 10_000), chargeDay: 27 },
          { ...fixed(null, "振込", 30_000), chargeDay: 28 },
        ],
      }),
    );
    const [, scholarship, transfer] = masters.recurringCosts;
    if (!scholarship || !transfer) throw new Error("マスタがありません");
    clock.set(jst("2026-12-28T02:00"));
    const started = view(await call("POST", root, {}));
    const candidates = [
      {
        recurringCostId: scholarship.id,
        name: "奨学金",
        chargedOn: "2026-12-27",
        amount: 10_000,
        unreflected: false,
      },
      {
        recurringCostId: transfer.id,
        name: "振込",
        chargedOn: "2026-12-28",
        amount: 30_000,
        unreflected: false,
      },
    ];
    // 家賃（15 日）は 8 日以上前なので並べない
    expect(started.step3.recentCharges).toEqual(candidates);
    await call("PUT", `${root}/steps/1`, {
      salary: 250_000,
      extraIncome: 0,
      extraIncomeMemo: null,
    });
    const ready = (draft: SettlementDraftResponse) => {
      if (draft.preview.kind !== "ready") throw new Error("見込みが出ていません");
      return draft.preview;
    };
    const cards = [{ cardId: 1, unpaid: 0 }];
    const reflected = ready(
      view(await call("PUT", `${root}/steps/3`, balances(20_000, cards, 200_000))),
    );
    expect(reflected.chargesToday.map((c) => c.name)).toEqual(["振込"]);
    const selected = view(
      await call(
        "PUT",
        `${root}/steps/3`,
        balances(20_000, cards, 240_000, [scholarship.id, transfer.id]),
      ),
    );
    expect(selected.step3.recentCharges).toEqual(
      candidates.map((c) => ({ ...c, unreflected: true })),
    );
    // 引き落とし後の残高（200,000 円）を写したときと、振替も記録漏れも同じになる
    expect(ready(selected).result).toEqual({
      ...reflected.result,
      unreflectedCostTotal: 40_000,
      mainRequired: reflected.result.mainRequired + 40_000,
      mainRemaining: reflected.result.mainRemaining + 40_000,
    });
    // 選んだ項目は確かめてあるので、当日の確認には出さない
    expect(ready(selected).chargesToday).toEqual([]);
    // 選んだ項目は、日がたっても残る。写し直して選びを外せば消える
    clock.set(jst("2027-01-10T08:00"));
    expect(view(await call("GET", root)).step3.recentCharges.map((c) => c.name)).toEqual([
      "奨学金",
      "振込",
    ]);
    expect(
      view(await call("PUT", `${root}/steps/3`, balances(20_000))).step3.recentCharges,
    ).toEqual([]);
  });

  it("定期支出の行にない ID と、同じ ID の重複は拒み、保存済みの残高を変えない", async () => {
    const { call } = await setup();
    const masters = viewMaster(
      await call("PUT", "/api/recurring-costs", { recurringCosts: [fixed(null, "家賃", 70_000)] }),
    );
    const id = masters.recurringCosts[0]?.id ?? 0;
    view(await call("POST", root, {}));
    const before = view(await call("PUT", `${root}/steps/3`, balances()));
    const cards = [{ cardId: 1, unpaid: 0 }];
    const unknown = await call("PUT", `${root}/steps/3`, balances(0, cards, 0, [id, 999]));
    expect(unknown.status).toBe(404);
    expect((await call("PUT", `${root}/steps/3`, balances(0, cards, 0, [id, id]))).status).toBe(
      400,
    );
    expect(view(await call("GET", root))).toEqual(before);
  });

  it("今日が引き落とし日に当たる定期支出の行を、見込みの chargesToday に並べる（Issue #122）", async () => {
    const { call, clock } = await setup();
    const annual = (
      name: string,
      chargeDay: number,
      renewalMonth: number,
      intervalMonths = 12,
      renewalYear: number | null = null,
    ) => ({
      id: null,
      name,
      chargeAmount: 12_000,
      intervalMonths,
      renewalMonth,
      renewalYear,
      archived: false,
      costGroup: "subscription",
      kind: "annual_reserve",
      chargeDay,
    });
    const masters = viewMaster(
      await call("PUT", "/api/recurring-costs", {
        recurringCosts: [
          annual("11日の年払い", 11, 12),
          annual("31日の年払い", 31, 12),
          annual("1月更新の年払い", 11, 1),
          annual("2か月ごとの11日", 11, 12, 2),
          annual("隔年12月の11日", 11, 12, 24, 2026),
          annual("来年12月の隔年", 11, 12, 24, 2025),
          { ...fixed(null, "10日の定額", 3_000), chargeDay: 10 },
          { ...fixed(null, "11日の定額", 3_000), chargeDay: 11 },
          { ...fixed(null, "12日の定額", 3_000), chargeDay: 12 },
        ],
      }),
    );
    const [onEleventh, onLastDay, , biMonthly, biennialNow, , , fixedEleventh, fixedTwelfth] =
      masters.recurringCosts;
    if (!onEleventh || !onLastDay || !biMonthly || !biennialNow || !fixedEleventh || !fixedTwelfth)
      throw new Error("マスタがありません");
    view(await call("POST", root, {}));
    view(
      await call("PUT", `${root}/steps/1`, {
        salary: 250_000,
        extraIncome: 0,
        extraIncomeMemo: null,
      }),
    );
    const charges = (draft: SettlementDraftResponse) =>
      draft.preview.kind === "ready" ? draft.preview.chargesToday : null;

    // 12 月 10 日はセットアップの日（前回の精算日に当たる）。今日の分は計算に入らないので並べない
    expect(charges(view(await call("PUT", `${root}/steps/3`, balances())))).toEqual([]);
    // 12 月 11 日：12 月が引き落とし月の年払い・2か月ごと・今年の隔年と、毎月定額（1 月更新・前年基準の隔年は対象外）
    clock.set(jst("2026-12-11T08:00"));
    expect(charges(view(await call("GET", root)))).toEqual([
      { recurringCostId: onEleventh.id, name: "11日の年払い" },
      { recurringCostId: biMonthly.id, name: "2か月ごとの11日" },
      { recurringCostId: biennialNow.id, name: "隔年12月の11日" },
      { recurringCostId: fixedEleventh.id, name: "11日の定額" },
    ]);
    clock.set(jst("2026-12-12T08:00"));
    const onTwelfth = view(await call("GET", root));
    expect(charges(onTwelfth)).toEqual([{ recurringCostId: fixedTwelfth.id, name: "12日の定額" }]);
    // 12月が引き落とし月のまとめ払い積立だけ recentCharges に入り、1月更新・前年基準の隔年は入らない
    expect(onTwelfth.step3.recentCharges).toEqual([
      {
        recurringCostId: onEleventh.id,
        name: "11日の年払い",
        chargedOn: "2026-12-11",
        amount: 12_000,
        unreflected: false,
      },
      {
        recurringCostId: biMonthly.id,
        name: "2か月ごとの11日",
        chargedOn: "2026-12-11",
        amount: 12_000,
        unreflected: false,
      },
      {
        recurringCostId: biennialNow.id,
        name: "隔年12月の11日",
        chargedOn: "2026-12-11",
        amount: 12_000,
        unreflected: false,
      },
      {
        recurringCostId: fixedEleventh.id,
        name: "11日の定額",
        chargedOn: "2026-12-11",
        amount: 3_000,
        unreflected: false,
      },
      {
        recurringCostId: fixedTwelfth.id,
        name: "12日の定額",
        chargedOn: "2026-12-12",
        amount: 3_000,
        unreflected: false,
      },
    ]);
    // 31 日指定は、その月の月末日（12 月は 31 日）
    clock.set(jst("2026-12-31T23:59"));
    expect(charges(view(await call("GET", root)))).toEqual([
      { recurringCostId: onLastDay.id, name: "31日の年払い" },
    ]);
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
      "水道",
    ]);
    expect(reopened.step2.lines[0]).toMatchObject({ amount: 80_000, edited: false });
    expect(reopened.step2.lines[1]).toEqual(saved.step2.lines[1]);
    expect(view(await call("POST", root, {}))).toEqual(reopened);
  });

  it("カードの組が違う保存は 409。保存後の支出やカード変更で残高照合が陳腐化する", async () => {
    const { call } = await setup();
    view(await call("POST", root, {}));
    const conflict = await call("PUT", `${root}/steps/3`, balances(19_000, []));
    expect(conflict.status).toBe(409);
    expect(ErrorResponse.parse(conflict.body).error).toEqual({ type: "CardSetChanged" });
    expect(view(await call("GET", root)).step3.balances).toBeNull();
    view(
      await call("PUT", `${root}/steps/1`, {
        salary: 250_000,
        extraIncome: 0,
        extraIncomeMemo: null,
      }),
    );
    view(await call("PUT", `${root}/steps/3`, balances(19_000)));
    const check = view(await call("GET", root));
    expect(check.step3).toMatchObject({
      balances: { main: 100_000, debit: 19_000, cards: [{ cardId: 1, unpaid: 0 }] },
      stale: false,
      cardsChanged: false,
    });
    await record(call, 700);
    const afterExpense = view(await call("GET", root));
    expect(afterExpense.step3.stale).toBe(true);
    expect(afterExpense.step3.cardsChanged).toBe(false);
    expect(afterExpense.preview).toEqual({
      kind: "not_ready",
      errors: [{ type: "BalancesStale" }],
    });
    expect(
      (
        await call("PUT", "/api/cards", {
          cards: [
            { id: 1, name: "Aカード", archived: true },
            { id: null, name: "Bカード", archived: false },
          ],
        })
      ).status,
    ).toBe(200);
    const afterCard = view(await call("GET", root));
    expect(afterCard.step3.cardsChanged).toBe(true);
    expect(afterCard.step3.activeCards).toEqual([{ id: 2, name: "Bカード" }]);
    expect(afterCard.preview).toMatchObject({
      kind: "not_ready",
      errors: expect.arrayContaining([{ type: "BalancesStale" }, { type: "BalancesCardsChanged" }]),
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
  for (const lines of [[], [fromMaster(rent.id), fromMaster(rent.id)]]) {
    expect((await call("PUT", `${root}/steps/2`, { lines })).status).toBe(400);
  }
  const missing = await call("PUT", `${root}/steps/2`, {
    lines: [fromMaster(rent.id), manual(999, 0)],
  });
  expect(missing.status).toBe(404);
  expect(ErrorResponse.parse(missing.body).error).toEqual({
    type: "NotFound",
    resource: "recurring_cost",
  });
  expect(view(await call("GET", root))).toEqual(pending);
  const extras = Array.from({ length: 199 }, (_, index) => ({
    kind: "adhoc",
    name: `臨時${index}`,
    amount: index,
  }));
  const inputs = [...extras, manual(rent.id, 80_000)];
  expect(
    (await call("PUT", `${root}/steps/2`, { lines: [...inputs, ...extras.slice(0, 1)] })).status,
  ).toBe(400);
  const saved = view(await call("PUT", `${root}/steps/2`, { lines: inputs }));
  expect(saved.step2.lines).toHaveLength(200);
  expect(saved.step2.lines[52]).toMatchObject({ name: "臨時52", amount: 52 });
  expect(saved.step2.lines[199]).toMatchObject({ edited: true, amount: 80_000 });
  const resaved = view(
    await call("PUT", `${root}/steps/2`, {
      lines: [...extras, manual(rent.id, 85_000)],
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
      "INSERT INTO expenses (id,cycle_id,occurred_on,amount,points_used,category_id,source,created_at,updated_at) VALUES (30,1,'2026-12-10',100,0,1,'web','2026-12-10T09:00:00Z','2026-12-10T09:00:00Z')",
    );
    const path = "/api/expenses";
    const row = { id: 30, occurredOn: "2026-12-10", createdAt: "2026-12-10T09:00:00.000Z" };
    expect((await call("GET", path)).body).toMatchObject({ expenses: [row] });
    expect((await call("PATCH", `${path}/30`, { memo: "編集" })).body).toMatchObject({
      ...row,
      memo: "編集",
    });
    expect((await call("GET", path)).body).toMatchObject({ expenses: [{ ...row, memo: "編集" }] });
  });

  it("支出の修正と削除でステップ3の残高だけが陳腐化し、ダッシュボードに反映される", async () => {
    const { call } = await setup();
    const res = await call("POST", "/api/expenses", {
      categoryId: 1,
      amount: 100,
      memo: "記録",
    });
    expect(res.status).toBe(201);
    const { id } = RecordExpenseResponse.parse(res.body).expense;
    const path = `/api/expenses/${id}`;
    view(await call("POST", root, {}));
    const save = async () => {
      view(await call("PUT", `${root}/steps/3`, balances(19_000)));
    };
    const verify = async (amount: number, stale: boolean) => {
      const draft = view(await call("GET", root));
      expect(draft.step3.stale).toBe(stale);
      expect((await call("GET", "/api/dashboard")).body).toMatchObject({
        boxes: [
          { kind: "weekday", budgetBoxId: 1 },
          { kind: "period", budgetBoxId: 2, cycleRemaining: 20_000 - amount },
        ],
      });
    };
    await save();
    const edited = await call("PATCH", path, { amount: 150 });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ id, amount: 150, pointsUsed: 0, memo: "記録" });
    expect((await call("GET", "/api/expenses")).body).toEqual({ expenses: [edited.body] });
    await verify(150, true);
    await save();
    expect((await call("DELETE", path)).status).toBe(204);
    await verify(0, true);
    expect((await call("GET", "/api/expenses")).body).toEqual({ expenses: [] });
    for (const result of [await call("PATCH", path, { amount: 1 }), await call("DELETE", path)])
      expect(result).toEqual({
        status: 404,
        body: { error: { type: "NotFound", resource: "expense" } },
      });
  });

  it("閉じたサイクルの明細を一覧と編集対象から除く", async () => {
    const { call } = await setup();
    const { expense } = RecordExpenseResponse.parse(
      (await call("POST", "/api/expenses", { categoryId: 1, amount: 100 })).body,
    );
    await env.DB.batch([
      env.DB.prepare("UPDATE cycles SET closed_at='2026-12-10T00:00:00.000Z' WHERE id=1"),
      env.DB.prepare(
        "INSERT INTO cycles (started_at,opening_net_balance) VALUES ('2026-12-10T00:00:00.000Z',0)",
      ),
    ]);
    expect((await call("GET", "/api/expenses")).body).toEqual({ expenses: [] });
    const path = `/api/expenses/${expense.id}`;
    for (const result of [await call("PATCH", path, { amount: 1 }), await call("DELETE", path)])
      expect(result).toEqual({
        status: 404,
        body: { error: { type: "NotFound", resource: "expense" } },
      });
  });
});
