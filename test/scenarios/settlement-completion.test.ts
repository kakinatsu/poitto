import { env } from "cloudflare:workers";
import { beforeAll, expect, it, vi } from "vitest";
import { createApp } from "../../src/api/app";
import { ErrorResponse } from "../../src/contract/error";
import { RecordExpenseResponse } from "../../src/contract/expense";
import { GetSettingsResponse } from "../../src/contract/settings";
import {
  CheckTransferResponse,
  CompleteSettlementResponse,
  ListSettlementsResponse,
} from "../../src/contract/settlement";
import { SettlementDraftResponse } from "../../src/contract/settlement-draft";
import { ShortcutExpenseResponse } from "../../src/contract/shortcut";
import type { PushSender } from "../../src/usecase/ports";
import { sendReminders } from "../../src/usecase/reminder/send-reminders";
import { completeSettlement } from "../../src/usecase/settlement/settlement-completion";
import { buildDeps, jst, useFreshDatabase } from "../integration/deps";
import { AUDIENCE, accessToken, createKey, TEAM_DOMAIN, type TestKey } from "./access-token";
import { type Call, caller } from "./app";

useFreshDatabase();
let key: TestKey;
let token: string;
beforeAll(async () => {
  key = await createKey("completion");
  token = await accessToken(key);
});
const root = "/api/settlement/draft";
const setup = async (start = "2026-12-10T08:00") => {
  const deps = buildDeps(jst(start));
  const app = createApp({
    ...deps,
    access: { teamDomain: TEAM_DOMAIN, audience: AUDIENCE, keys: async () => [key.publicJwk] },
    shortcutToken: "scenario-token",
  });
  const call = caller(app, token);
  expect(
    (
      await call("POST", "/api/setup", {
        payday: 25,
        defaultSalary: 100000,
        lunchDailyAmount: 0,
        otherCycleAmount: 30000,
        firstCycleOtherAmount: 30000,
        balances: {
          main: 100000,
          debit: 20000,
          suica: 0,
          paypay: 0,
          cash: 0,
          cards: [],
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
            name: "食品",
            budgetBoxId: 2,
            archived: false,
          },
        ],
      })
    ).status,
  ).toBe(200);
  SettlementDraftResponse.parse((await call("POST", root, {})).body);
  return { app, call, deps };
};
const step = async (call: Call, n: number, body: unknown) =>
  SettlementDraftResponse.parse((await call("PUT", `${root}/steps/${n}`, body)).body);
const balances = (debit = 18000, main = 100000, unreflectedCostIds: readonly number[] = []) => ({
  main,
  debit,
  suica: 0,
  paypay: 0,
  cash: 0,
  cards: [],
  unreflectedCostIds,
});
const prepare = async (call: Call, salary = 100000, debit = 18000, main = 100000) => {
  await step(call, 1, { salary, extraIncome: 0, extraIncomeMemo: null });
  await step(call, 2, { lines: [] });
  await step(call, 3, balances(debit, main));
};
const complete = (call: Call, unrecorded = true) =>
  call("POST", `${root}/complete`, {
    acknowledged: { lowVariable: true, samePayPeriod: true, unrecorded },
  });
const undo = (call: Call) => call("POST", "/api/settlements/latest/undo", {});
const error = (response: Awaited<ReturnType<Call>>, status = 409) => {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  return ErrorResponse.parse(response.body).error;
};
const success = (r: Awaited<ReturnType<Call>>) => {
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return CompleteSettlementResponse.parse(r.body);
};
const expense = async (call: Call, amount: number) =>
  RecordExpenseResponse.parse(
    (await call("POST", "/api/expenses", { amount, categoryId: 1 })).body,
  );
it("1：ショートカット支出後は残高の再入力で確定する", async () => {
  const { app, call } = await setup();
  await prepare(call);
  const res = await app.request("/api/shortcut/expenses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer scenario-token" },
    body: JSON.stringify({ amount: 500, category: "食品" }),
  });
  expect(res.status).toBe(201);
  expect(ShortcutExpenseResponse.parse(await res.json()).expense.amount).toBe(500);
  expect(error(await complete(call))).toEqual({
    type: "SettlementNotReady",
    errors: [{ type: "BalancesStale" }],
  });
  await step(call, 3, balances(17500));
  expect(success(await complete(call)).input.balances.debit).toBe(17500);
});
it("2：記録漏れが 0 でないときは同意が必要で、同意して確定できる", async () => {
  const { call } = await setup();
  await prepare(call);
  expect(error(await complete(call, false))).toEqual({
    type: "SettlementNotReady",
    errors: [{ type: "UnrecordedNotAcknowledged", unrecordedAmount: 102000 }],
  });
  expect(success(await complete(call, true)).result.unrecordedAmount).toBe(102000);
});
it("3：中断中の支出やカード変更があると、再開時の見込みが未準備になる", async () => {
  const { call } = await setup();
  await prepare(call);
  await expense(call, 840);
  expect(
    (
      await call("PUT", "/api/cards", {
        cards: [{ id: null, name: "Cカード", archived: false }],
      })
    ).status,
  ).toBe(200);
  const draft = SettlementDraftResponse.parse((await call("GET", root)).body);
  expect(draft.step3.stale).toBe(true);
  expect(draft.step3.cardsChanged).toBe(true);
  expect(draft.preview).toMatchObject({
    kind: "not_ready",
    errors: expect.arrayContaining([{ type: "BalancesStale" }, { type: "BalancesCardsChanged" }]),
  });
});
it("4：取消、再確定の後、支出のあるサイクルは取り消せない", async () => {
  const { call } = await setup();
  await prepare(call);
  const first = success(await complete(call));
  const restored = SettlementDraftResponse.parse((await undo(call)).body);
  expect(restored.cycleId).toBe(first.cycleId);
  expect(restored.step1.salary).toBe(first.input.salary);
  expect(success(await complete(call)).result).toEqual(first.result);
  await expense(call, 1);
  expect(error(await undo(call))).toEqual({ type: "NextCycleNotEmpty" });
});
const rows = async () =>
  Promise.all(
    [
      "settlements",
      "settlement_transfers",
      "cycles",
      "settlement_cost_lines",
      "settlement_balances",
    ].map(
      async (table) => (await env.DB.prepare(`SELECT * FROM ${table} ORDER BY id`).all()).results,
    ),
  );
it("確定の途中で変更回数が変わると、照合トリガーが先行する全書き込みを戻す", async () => {
  const { call } = await setup();
  await prepare(call);
  await env.DB.prepare(
    "CREATE TRIGGER test_change AFTER INSERT ON settlement_transfers BEGIN UPDATE cycles SET expense_change_count=expense_change_count+1 WHERE id=1; END",
  ).run();
  const before = await rows();
  expect(error(await complete(call))).toEqual({ type: "CompleteConflict" });
  expect(await rows()).toEqual(before);
});
it("次サイクルに支出が割り込むと、先に削除した下書きと明細も戻る", async () => {
  const { call } = await setup();
  await prepare(call);
  success(await complete(call));
  SettlementDraftResponse.parse((await call("POST", root, {})).body);
  await step(call, 2, { lines: [{ kind: "adhoc", name: "臨時", amount: 1 }] });
  await env.DB.prepare(
    "CREATE TRIGGER test_expense BEFORE DELETE ON cycles BEGIN INSERT INTO expenses(cycle_id,occurred_on,amount,points_used,category_id,source,created_at,updated_at) VALUES(OLD.id,'2026-12-10',1,0,1,'web','2026-12-10T00:00:00Z','2026-12-10T00:00:00Z'); END",
  ).run();
  const before = await rows();
  expect(error(await undo(call))).toEqual({ type: "UndoConflict" });
  expect(await rows()).toEqual(before);
});

it("確定対象と入力の不足を区別し、赤字では不足額を補填する", async () => {
  const { call } = await setup();
  expect(error(await undo(call))).toEqual({ type: "NotLatest" });
  expect(error(await complete(call), 422).type).toBe("SettlementNotReady");
  await prepare(call, 0);
  const completed = success(await complete(call));
  expect(completed.result.allocation).toEqual({ kind: "deficit", shortfall: 2000 });
  expect(error(await complete(call), 404)).toEqual({
    type: "NotFound",
    resource: "settlement_draft",
  });
  SettlementDraftResponse.parse((await call("POST", root, {})).body);
  await step(call, 1, { salary: 30000, extraIncome: 0, extraIncomeMemo: null });
  await step(call, 3, balances(30000, 88000));
  expect(success(await complete(call)).input.costLines).toEqual([]);
});
it("確定の読取後にステップ2が修正されたら、新しい入力を保つ", async () => {
  const { deps, call } = await setup();
  await prepare(call);
  const original = deps.settlements.complete;
  const result = await completeSettlement(
    {
      ...deps,
      settlements: {
        ...deps.settlements,
        complete: async (write) => {
          await step(call, 2, { lines: [{ kind: "adhoc", name: "調整", amount: 42 }] });
          return original(write);
        },
      },
    },
    { lowVariable: true, samePayPeriod: true, unrecorded: true },
  );
  expect(result.isErr() && result.error.type).toBe("CompleteConflict");
  expect(success(await complete(call)).input.costLines[0]?.amount).toBe(42);
});
it("確定・取消の予期しないDB障害は500になる", async () => {
  const { call } = await setup();
  await prepare(call);
  await env.DB.prepare(
    "CREATE TRIGGER test_failure BEFORE INSERT ON settlement_transfers BEGIN SELECT RAISE(ABORT,'test fault'); END",
  ).run();
  expect(error(await complete(call), 500)).toEqual({ type: "InternalError" });
  await env.DB.prepare("DROP TRIGGER test_failure").run();
  success(await complete(call));
  await env.DB.prepare(
    "CREATE TRIGGER test_failure BEFORE DELETE ON settlement_transfers BEGIN SELECT RAISE(ABORT,'test fault'); END",
  ).run();
  expect(error(await undo(call), 500)).toEqual({ type: "InternalError" });
});

const history = async (call: Call) => {
  const response = await call("GET", "/api/settlements");
  expect(response.status).toBe(200);
  return ListSettlementsResponse.parse(response.body).settlements;
};
const check = (call: Call, settlement: number, transfer: number, checked: boolean) =>
  call("PATCH", `/api/settlements/${settlement}/transfers/${transfer}`, { checked });

it("確定時の明細と振替を新しい順に返し、チェックの再送・解除・取消を保存する", async () => {
  const { call, deps } = await setup();
  expect(await history(call)).toEqual([]);
  const settings = GetSettingsResponse.parse((await call("GET", "/api/settings")).body);
  expect(
    (
      await call("PUT", "/api/settings", {
        ...settings,
        sweepRule: { kind: "fixed", label: "返済先", amount: 500 },
      })
    ).status,
  ).toBe(200);
  await prepare(call, 100000, 18000, 200000);
  const first = success(await complete(call));
  const transfer = first.transfers.find((row) => row.kind === "extra_repayment");
  if (!transfer) throw new Error("追加返済の振替がない");
  deps.clock.set(jst("2027-01-10T08:00"));
  const checked = CheckTransferResponse.parse(
    (await check(call, first.id, transfer.id, true)).body,
  );
  expect(checked).toEqual({ ...transfer, checkedAt: "2027-01-09T23:00:00.000Z" });
  deps.clock.set(jst("2027-01-11T08:00"));
  expect((await check(call, first.id, transfer.id, true)).body).toEqual(checked);
  SettlementDraftResponse.parse((await call("POST", root, {})).body);
  await step(call, 1, { salary: 0, extraIncome: 0, extraIncomeMemo: null });
  await step(call, 3, balances(0, 0));
  const second = success(await complete(call));
  expect(await history(call)).toEqual([
    second,
    { ...first, transfers: first.transfers.map((row) => (row.id === transfer.id ? checked : row)) },
  ]);
  expect(error(await check(call, second.id, transfer.id, false), 404)).toEqual({
    type: "NotFound",
    resource: "transfer",
  });
  expect(error(await check(call, first.id, 999, false), 404)).toEqual({
    type: "NotFound",
    resource: "transfer",
  });
  expect(error(await check(call, 999, transfer.id, false), 404)).toEqual({
    type: "NotFound",
    resource: "settlement",
  });
  expect((await check(call, first.id, transfer.id, false)).body).toEqual(transfer);
  expect(await history(call)).toEqual([second, first]);
  const target = second.transfers[0];
  if (!target) throw new Error("赤字補填の振替がない");
  expect((await check(call, second.id, target.id, true)).status).toBe(200);
  expect((await undo(call)).status).toBe(200);
  expect(await history(call)).toEqual([first]);
  expect(error(await check(call, second.id, target.id, false), 404)).toEqual({
    type: "NotFound",
    resource: "settlement",
  });
});

it("振替と費用行のない確定済み精算も返す", async () => {
  const { call } = await setup();
  await prepare(call);
  success(await complete(call));
  SettlementDraftResponse.parse((await call("POST", root, {})).body);
  await step(call, 1, { salary: 0, extraIncome: 0, extraIncomeMemo: null });
  await step(call, 3, balances(30000, 88000));
  const second = success(await complete(call));
  expect(second.transfers).toEqual([]);
  expect((await history(call))[0]).toEqual(second);
});

it("確定済みの必須列が欠けたデータは履歴として返さない", async () => {
  const { call } = await setup();
  await prepare(call);
  success(await complete(call));
  // 破損した読取結果を模擬する。テスト専用 DB に同名のビューを作る。
  await env.DB.prepare("ALTER TABLE settlements RENAME TO saved_settlements").run();
  await env.DB.prepare(
    "CREATE VIEW settlements AS SELECT NULL AS salary, s.* FROM saved_settlements s",
  ).run();
  expect(error(await call("GET", "/api/settlements"), 500)).toEqual({ type: "InternalError" });
});

it("精算の履歴と振替チェックは、セットアップ前なら NotSetUp（409）", async () => {
  const deps = buildDeps(jst("2026-12-10T08:00"));
  const app = createApp({
    ...deps,
    access: { teamDomain: TEAM_DOMAIN, audience: AUDIENCE, keys: async () => [key.publicJwk] },
    shortcutToken: "scenario-token",
  });
  const call = caller(app, token);
  for (const [method, path, body] of [
    ["GET", "/api/settlements", undefined],
    ["PATCH", "/api/settlements/1/transfers/1", { checked: true }],
  ] as const) {
    const response = await call(method, path, body);
    expect(response.status).toBe(409);
    expect(ErrorResponse.parse(response.body).error).toEqual({ type: "NotSetUp" });
  }
});

it("精算を終えたサイクルの目安日には振り返りだけを送る", async () => {
  const { deps, call } = await setup();
  deps.clock.set(jst("2026-12-27T23:59"));
  await prepare(call);
  success(await complete(call));
  const settings = GetSettingsResponse.parse((await call("GET", "/api/settings")).body);
  expect((await call("PUT", "/api/settings", { ...settings, pushEnabled: true })).status).toBe(200);
  const sub = { endpoint: "https://push.example.invalid/b", keys: { auth: "abc", p256dh: "xyz" } };
  expect((await call("POST", "/api/push-subscriptions", sub)).status).toBe(204);
  deps.clock.set(jst("2026-12-28T00:00"));
  const send = vi.fn<PushSender>().mockResolvedValue("sent");
  await sendReminders({ ...deps, send });
  expect(send.mock.calls).toEqual([[sub, "昨日の振り返りをしましょう。"]]);
  deps.clock.set(jst("2026-12-29T00:00"));
  await sendReminders({ ...deps, send });
  expect(send).toHaveBeenCalledTimes(1);
});

it("完了3日後の並行Cronは購読ごとに一度送り、一時失敗した購読だけを再試行する", async () => {
  const { deps, call } = await setup();
  deps.clock.set(jst("2026-12-27T09:00"));
  await prepare(call);
  success(await complete(call));
  const settings = GetSettingsResponse.parse((await call("GET", "/api/settings")).body);
  expect((await call("PUT", "/api/settings", { ...settings, pushEnabled: true })).status).toBe(200);
  const sub = (name: string) => ({
    endpoint: `https://push.example.invalid/${name}`,
    keys: { auth: "abc", p256dh: "xyz" },
  });
  const good = sub("good"),
    bad = sub("bad"),
    temporary = sub("temporary");
  for (const item of [good, bad, temporary])
    expect((await call("POST", "/api/push-subscriptions", item)).status).toBe(204);
  deps.clock.set(jst("2026-12-30T09:00"));
  const send = vi.fn<PushSender>(async (item) => {
    if (item.endpoint === temporary.endpoint) throw new Error("503");
    return item.endpoint === bad.endpoint ? "expired" : "sent";
  });
  const run = () => sendReminders({ ...deps, send });
  const results = await Promise.all([run(), run()]);
  expect(results.some((r) => r.isErr())).toBe(true);
  expect(send.mock.calls.filter(([item]) => item.endpoint === good.endpoint)).toEqual([
    [good, "昨日の振り返りをしましょう。"],
  ]);
  expect(await deps.reminders.list()).toEqual([good, temporary]);
  send.mockClear().mockResolvedValue("sent");
  expect((await run()).isOk()).toBe(true);
  expect(send.mock.calls).toEqual([[temporary, "昨日の振り返りをしましょう。"]]);
  deps.clock.set(jst("2026-12-31T09:00"));
  await run();
  expect(send).toHaveBeenCalledTimes(1);
});

it("目安日翌日に通知したサイクルを後日精算しても振り返りを重ねない", async () => {
  const { deps, call } = await setup();
  const settings = GetSettingsResponse.parse((await call("GET", "/api/settings")).body);
  await call("PUT", "/api/settings", { ...settings, pushEnabled: true, reminderOffsetDays: 3 });
  await call("POST", "/api/push-subscriptions", {
    endpoint: "https://push.example.invalid/sub",
    keys: { auth: "abc", p256dh: "xyz" },
  });
  const send = vi.fn<PushSender>().mockResolvedValue("sent");
  deps.clock.set(jst("2026-12-29T09:00"));
  await sendReminders({ ...deps, send });
  expect(send).toHaveBeenCalledTimes(1);
  deps.clock.set(jst("2026-12-30T09:00"));
  await prepare(call);
  success(await complete(call));
  deps.clock.set(jst("2026-12-31T09:00"));
  await sendReminders({ ...deps, send });
  expect(send).toHaveBeenCalledTimes(1);
});

it("カード追加だけでも確定を拒み、未払残高を写し直すと履歴に残る", async () => {
  const { call } = await setup();
  await prepare(call);
  expect(
    (await call("PUT", "/api/cards", { cards: [{ id: null, name: "Cカード", archived: false }] }))
      .status,
  ).toBe(200);
  expect(error(await complete(call))).toEqual({
    type: "SettlementNotReady",
    errors: [{ type: "BalancesCardsChanged" }],
  });
  expect(await history(call)).toEqual([]);
  await step(call, 3, { ...balances(), cards: [{ cardId: 1, unpaid: 500 }] });
  const saved = success(await complete(call));
  expect(saved.input.balances.cards).toMatchObject([{ unpaid: 500 }]);
  expect(await history(call)).toEqual([saved]);
});

it("給料日の変更で確定済みの給料月を動かさない", async () => {
  const { call } = await setup("2026-12-28T08:00");
  await prepare(call);
  const saved = success(await complete(call));
  expect(saved.payMonth).toEqual({ year: 2026, month: 12 });
  const settings = GetSettingsResponse.parse((await call("GET", "/api/settings")).body);
  expect((await call("PUT", "/api/settings", { ...settings, payday: 31 })).status).toBe(200);
  expect(await history(call)).toEqual([saved]);
  await undo(call);
  expect(await history(call)).toEqual([]);
  expect(success(await complete(call)).payMonth).toEqual({ year: 2026, month: 11 });
});

it("給料日をまたいで確定しても下書き開始日の給料月を使う", async () => {
  const { call, deps } = await setup("2026-12-24T23:59");
  await prepare(call);
  deps.clock.set(jst("2026-12-25T00:00"));
  const saved = success(await complete(call));
  expect(saved.payMonth).toEqual({ year: 2026, month: 11 });
  expect(await history(call)).toEqual([saved]);
});

it("JST の給料日午前0時から当月分。下書き中の設定変更は確定時に反映する", async () => {
  const { call } = await setup("2026-12-25T00:00");
  await prepare(call);
  expect(success(await complete(call)).payMonth).toEqual({ year: 2026, month: 12 });
  expect((await undo(call)).status).toBe(200);
  const settings = GetSettingsResponse.parse((await call("GET", "/api/settings")).body);
  expect((await call("PUT", "/api/settings", { ...settings, payday: 26 })).status).toBe(200);
  const saved = success(await complete(call));
  expect(saved.payMonth).toEqual({ year: 2026, month: 11 });
  expect((await call("PUT", "/api/settings", settings)).status).toBe(200);
  expect(await history(call)).toEqual([saved]);
});

it("定期支出の引き落とし日を下書きと確定時に返し、マスタ変更後の履歴にも残す", async () => {
  const { call } = await setup();
  const saveMaster = async (id: number | null, chargeDay: number) => {
    expect(
      (
        await call("PUT", "/api/recurring-costs", {
          recurringCosts: [
            {
              id,
              name: "家賃",
              costGroup: "living",
              kind: "fixed",
              amount: 70000,
              chargeDay,
              archived: false,
            },
          ],
        })
      ).status,
    ).toBe(200);
  };
  await saveMaster(null, 31);
  const draft = SettlementDraftResponse.parse((await call("GET", root)).body);
  expect(draft.step2.lines[0]?.source).toMatchObject({ chargeDay: 31 });
  await step(call, 1, { salary: 100000, extraIncome: 0, extraIncomeMemo: null });
  await step(call, 2, {
    lines: [
      { kind: "recurring_cost", recurringCostId: 1, amount: { entry: "master" } },
      { kind: "adhoc", name: "臨時", amount: 500 },
    ],
  });
  await step(call, 3, balances());
  const saved = success(await complete(call));
  expect(saved.input.costLines[0]?.source).toMatchObject({ chargeDay: 31 });
  expect(saved.input.costLines[1]?.source).toEqual({ kind: "adhoc" });
  await saveMaster(1, 12);
  expect(await history(call)).toEqual([saved]);
});

it("「まだ反映されていない」定期支出を、確定・履歴・取り消しで保つ", async () => {
  const { call, deps } = await setup();
  const saved = await call("PUT", "/api/recurring-costs", {
    recurringCosts: [
      {
        id: null,
        name: "奨学金",
        costGroup: "debt_minimum",
        kind: "fixed",
        amount: 10000,
        chargeDay: 27,
        archived: false,
      },
    ],
  });
  expect(saved.status).toBe(200);
  deps.clock.set(jst("2026-12-28T02:00"));
  await step(call, 1, { salary: 100000, extraIncome: 0, extraIncomeMemo: null });
  await step(call, 3, balances(18000, 212000, [1]));
  const done = success(await complete(call));
  // 212,000 ＋ 18,000 − 10,000
  expect(done.result).toMatchObject({ unreflectedCostTotal: 10000, netBalance: 220000 });
  expect(await history(call)).toEqual([done]);
  // 次のサイクルの下書きに選んだものがあっても、取り消せる
  SettlementDraftResponse.parse((await call("POST", root, {})).body);
  await step(call, 3, balances(18000, 212000, [1]));
  const reopened = SettlementDraftResponse.parse((await undo(call)).body);
  expect(reopened.step3.recentCharges).toEqual([
    {
      recurringCostId: 1,
      name: "奨学金",
      chargedOn: "2026-12-27",
      amount: 10000,
      unreflected: true,
    },
  ]);
  expect(success(await complete(call)).result).toEqual(done.result);
});
it("確定の読取後に「まだ反映されていない」の選びが変わったら、確定しない", async () => {
  const { deps, call } = await setup();
  const master = await call("PUT", "/api/recurring-costs", {
    recurringCosts: [
      {
        id: null,
        name: "奨学金",
        costGroup: "debt_minimum",
        kind: "fixed",
        amount: 10000,
        chargeDay: 27,
        archived: false,
      },
    ],
  });
  expect(master.status).toBe(200);
  deps.clock.set(jst("2026-12-28T02:00"));
  await step(call, 1, { salary: 100000, extraIncome: 0, extraIncomeMemo: null });
  await step(call, 3, balances());
  const result = await completeSettlement(
    {
      ...deps,
      settlements: {
        ...deps.settlements,
        complete: async (write) => {
          await step(call, 3, balances(18000, 100000, [1]));
          return deps.settlements.complete(write);
        },
      },
    },
    { lowVariable: true, samePayPeriod: true, unrecorded: true },
  );
  expect(result.isErr() && result.error.type).toBe("CompleteConflict");
  expect(success(await complete(call)).result.unreflectedCostTotal).toBe(10000);
});

it("貯金から出す印の編集で残高の写し直しになり、確定と履歴の累計（今月分含む）に反映する", async () => {
  const { call } = await setup();
  // 1 サイクル目：印なしのまま精算完了（過去の精算の表示が変わらない確認用）
  await prepare(call, 100_000, 18_000, 200_000);
  const past = success(await complete(call));
  expect(past.result.fromSavingsTotal).toBe(0);
  expect(past.result.totalSweep).toBe(98_000);
  expect(past.result.savingsNet).toBe(98_000);

  // 2 サイクル目：印あり 10,000 円と印なし 2,000 円を記録して下書き
  const marked = RecordExpenseResponse.parse(
    (await call("POST", "/api/expenses", { amount: 10_000, categoryId: 1, fromSavings: true }))
      .body,
  );
  await expense(call, 2_000);
  SettlementDraftResponse.parse((await call("POST", root, {})).body);
  await step(call, 1, { salary: 100_000, extraIncome: 0, extraIncomeMemo: null });
  await step(call, 2, { lines: [] });
  await step(call, 3, balances(18_000, 200_000));

  // 残高を写したあとに印を編集すると、残高の写し直し（BalancesStale）になる
  expect(
    (await call("PATCH", `/api/expenses/${marked.expense.id}`, { fromSavings: false })).status,
  ).toBe(200);
  expect(error(await complete(call))).toEqual({
    type: "SettlementNotReady",
    errors: [{ type: "BalancesStale" }],
  });
  // 印を戻して残高を写し直し、確定する
  expect(
    (await call("PATCH", `/api/expenses/${marked.expense.id}`, { fromSavings: true })).status,
  ).toBe(200);
  await step(call, 3, balances(18_000, 200_000));
  const second = success(await complete(call));
  expect(second.result.fromSavingsTotal).toBe(10_000);
  expect(second.result.savingsNet).toBe(second.result.totalSweep - 10_000);

  // 進行中の 3 サイクル目にも印あり 3,500 円を記録する
  await call("POST", "/api/expenses", { amount: 3_500, categoryId: 1, fromSavings: true });
  const list = ListSettlementsResponse.parse((await call("GET", "/api/settlements")).body);
  expect(list.fromSavingsTotal).toBe(13_500);
  expect(list.settlements[0]).toEqual(second);
  expect(list.settlements[1]).toEqual(past);
});

it("予算の余りを確定時と履歴で同じ値で返し、貯金から出した支出を除き、記録漏れを引く", async () => {
  const { call, deps } = await setup();
  const category = (id: number | null, name: string, budgetBoxId: number) => ({
    id,
    name,
    budgetBoxId,
    archived: false,
  });
  const putCategories = async (categories: readonly ReturnType<typeof category>[]) =>
    expect((await call("PUT", "/api/categories", { categories })).status).toBe(200);
  await putCategories([category(1, "食品", 2), category(null, "昼食", 1)]);
  // 昼ごはんの枠は 0 円なので、500 円はまるごと昼ごはんの超過になる（それ以外には移さない）
  await expense(call, 4_000);
  await call("POST", "/api/expenses", { amount: 500, categoryId: 2 });
  await call("POST", "/api/expenses", { amount: 9_000, categoryId: 1, fromSavings: true });
  await prepare(call);
  const first = success(await complete(call));
  const unrecorded = -first.result.unrecordedAmount;
  expect(unrecorded).not.toBe(0);
  expect(first.budgetLeftover).toEqual({
    boxes: [
      { budgetBoxId: 1, name: "昼ごはん", leftover: -500 },
      { budgetBoxId: 2, name: "それ以外", leftover: 26_000 },
    ],
    unrecorded,
    total: 25_500 + unrecorded,
  });
  expect((await history(call))[0]).toEqual(first);

  // 支出のない次のサイクルは、枠の額がまるごと余る。前のサイクルの支出は混ざらない
  deps.clock.set(jst("2026-12-28T08:00"));
  SettlementDraftResponse.parse((await call("POST", root, {})).body);
  await prepare(call);
  const second = success(await complete(call));
  expect(second.budgetLeftover.boxes.map((box) => box.leftover)).toEqual([0, 30_000]);

  // 内訳は、いまのカテゴリの割り当てで集計する。割り当てを変えても、合計は変わらない
  await putCategories([category(1, "食品", 1), category(2, "昼食", 1)]);
  const [latest, moved] = await history(call);
  expect(latest).toEqual(second);
  expect(moved?.budgetLeftover).toEqual({
    boxes: [
      { budgetBoxId: 1, name: "昼ごはん", leftover: -4_500 },
      { budgetBoxId: 2, name: "それ以外", leftover: 30_000 },
    ],
    unrecorded,
    total: first.budgetLeftover.total,
  });
});
