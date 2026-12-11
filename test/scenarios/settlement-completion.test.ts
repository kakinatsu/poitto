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
const setup = async () => {
  const deps = buildDeps(jst("2026-12-10T08:00"));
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
        variableBudget: 30000,
        debitOpeningBalance: 20000,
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
            defaultPaymentKind: "debit",
            archived: false,
            countsTowardDailyCap: false,
            cycleLimit: null,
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
const prepare = async (call: Call, salary = 100000) => {
  await step(call, 1, { salary, extraIncome: 0, extraIncomeMemo: null });
  await step(call, 2, { lines: [{ kind: "pre_start", amount: 0 }] });
  await step(call, 3, { debitActualBalance: 18000 });
  await step(call, 4, { recordedTotal: 0, externalActual: 0 });
};
const complete = (call: Call) =>
  call("POST", `${root}/complete`, { acknowledged: { lowVariable: true, samePayPeriod: true } });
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
    (await call("POST", "/api/expenses", { amount, categoryId: 1, paymentKind: "external" })).body,
  );
it("1：ショートカットのデビット支出後は再入力で確定する", async () => {
  const { app, call } = await setup();
  await prepare(call);
  const res = await app.request("/api/shortcut/expenses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer scenario-token" },
    body: JSON.stringify({ amount: 500, category: "食品" }),
  });
  expect(res.status).toBe(201);
  expect(ShortcutExpenseResponse.parse(await res.json()).expense.paymentKind).toBe("debit");
  expect(error(await complete(call))).toEqual({
    type: "SettlementNotReady",
    errors: [{ type: "DebitBalanceStale" }],
  });
  await step(call, 3, { debitActualBalance: 17500 });
  expect(success(await complete(call)).input.debitActualBalance).toBe(17500);
});
it("2：外部払いの最新合計を確認し直す", async () => {
  const { call } = await setup();
  await prepare(call);
  await expense(call, 380);
  expect(error(await complete(call))).toEqual({
    type: "SettlementNotReady",
    errors: [{ type: "ExternalTotalChanged", latest: 380 }],
  });
  await step(call, 4, { recordedTotal: 380, externalActual: 400 });
  expect(success(await complete(call)).input.external).toEqual({ recordedTotal: 380, actual: 400 });
});
it("3：再開時の見込みが中断中の支出を含む", async () => {
  const { call } = await setup();
  await prepare(call);
  await expense(call, 840);
  const draft = SettlementDraftResponse.parse((await call("GET", root)).body);
  expect(draft.step4.recordedTotal).toBe(840);
  expect(draft.preview).toEqual({
    kind: "not_ready",
    errors: [{ type: "ExternalTotalChanged", latest: 840 }],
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
    ["settlements", "settlement_transfers", "cycles", "settlement_cost_lines"].map(
      async (table) => (await env.DB.prepare(`SELECT * FROM ${table} ORDER BY id`).all()).results,
    ),
  );
it("確定の途中で変更回数が変わると、照合トリガーが先行する全書き込みを戻す", async () => {
  const { call } = await setup();
  await prepare(call);
  await env.DB.prepare(
    "CREATE TRIGGER test_change AFTER INSERT ON settlement_transfers BEGIN UPDATE cycles SET debit_change_count=debit_change_count+1 WHERE id=1; END",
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
    "CREATE TRIGGER test_expense BEFORE DELETE ON cycles BEGIN INSERT INTO expenses(cycle_id,occurred_on,amount,category_id,payment_kind,source,created_at,updated_at) VALUES(OLD.id,'2026-12-10',1,1,'external','web','2026-12-10T00:00:00Z','2026-12-10T00:00:00Z'); END",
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
  expect(completed.result.allocation).toEqual({ kind: "deficit", shortfall: 12000 });
  expect(error(await complete(call), 404)).toEqual({
    type: "NotFound",
    resource: "settlement_draft",
  });
  SettlementDraftResponse.parse((await call("POST", root, {})).body);
  await step(call, 1, { salary: 30000, extraIncome: 0, extraIncomeMemo: null });
  await step(call, 3, { debitActualBalance: 30000 });
  await step(call, 4, { recordedTotal: 0, externalActual: 0 });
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
          await step(call, 2, { lines: [{ kind: "pre_start", amount: 42 }] });
          return original(write);
        },
      },
    },
    { lowVariable: true, samePayPeriod: true },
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
  await prepare(call);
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
  await step(call, 3, { debitActualBalance: 0 });
  await step(call, 4, { recordedTotal: 0, externalActual: 0 });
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
  await step(call, 3, { debitActualBalance: 30000 });
  await step(call, 4, { recordedTotal: 0, externalActual: 0 });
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
