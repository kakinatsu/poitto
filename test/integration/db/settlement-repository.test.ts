import { env } from "cloudflare:workers";
import { Result } from "better-result";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  cards,
  categories,
  cycles,
  expenses,
  recurringCosts,
  settlementBalances,
  settlementCostLines,
  settlements,
  settlementTransfers,
} from "../../../src/db/schema";
import { readBalances, readCostLine, readDraft } from "../../../src/db/settlement-draft-row";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { Id } from "../../../src/domain/ids";
import { Yen } from "../../../src/domain/money/yen";
import { NonEmptyText } from "../../../src/domain/non-empty-text";
import {
  completeSettlement,
  undoLastSettlement,
} from "../../../src/usecase/settlement/settlement-completion";
import {
  getSettlementDraft,
  startSettlement,
} from "../../../src/usecase/settlement/settlement-draft";
import { checkTransfer, listSettlements } from "../../../src/usecase/settlement/settlement-history";
import {
  updateStep1,
  updateStep2,
  updateStep3,
} from "../../../src/usecase/settlement/settlement-step";
import { setUp } from "../../../src/usecase/setup/set-up";
import { buildDeps, jst, useFreshDatabase } from "../deps";

useFreshDatabase();
const date = "2026-12-10T08:00";
const timestamp = "2026-12-09T23:00:00.000Z";
const emptyBalances = {
  main: Yen.zero,
  debit: Yen.zero,
  suica: Yen.zero,
  paypay: Yen.zero,
  cash: Yen.zero,
  cards: [],
};
const emptyStep3 = { ...emptyBalances, unreflectedCosts: [] };

const setup = async () => {
  const deps = buildDeps(jst(date));
  const initial = await setUp(deps, {
    defaultSalary: Yen.zero,
    payday: DayOfMonth.of(25).unwrap(),
    lunchDailyAmount: Yen.zero,
    otherCycleAmount: Yen.zero,
    firstCycleOtherAmount: Yen.zero,
    balances: emptyBalances,
  });
  return { deps, cycle: initial.unwrap().cycle };
};

describe("精算下書きの DB 制約と境界", () => {
  it("確定済みと下書きの列の混在、範囲外のステップを拒む", async () => {
    const { deps, cycle } = await setup();
    const draft = {
      cycleId: cycle.id,
      status: "draft",
      currentStep: 1,
      startedAt: timestamp,
    } as const;
    for (const invalid of [
      { ...draft, status: "completed" as const },
      { ...draft, totalSweep: 0 },
      { ...draft, netBalance: 0 },
      { ...draft, completedAt: timestamp },
      { ...draft, currentStep: 2.5 },
      { ...draft, currentStep: 6 },
    ]) {
      await expect(deps.db.insert(settlements).values(invalid)).rejects.toThrow();
    }
    expect(await deps.db.select().from(settlements)).toEqual([]);
  });

  it("同じ定期支出の複数行を拒み、臨時行は複数置ける", async () => {
    const { deps } = await setup();
    const view = (await startSettlement(deps)).unwrap();
    const settlementId = view.draft.id;
    const common = { settlementId, name: "費用", amount: 1, confirmed: 1, sortOrder: 1 };
    const insert = (values: typeof settlementCostLines.$inferInsert) =>
      deps.db.insert(settlementCostLines).values(values);
    await expect(
      insert({ ...common, source: "adhoc", confirmed: 0, amount: null }),
    ).rejects.toThrow();
    await expect(insert({ ...common, source: "recurring_cost" })).rejects.toThrow();
    await deps.db.insert(recurringCosts).values({
      id: 1,
      name: "費用",
      kind: "fixed",
      costGroup: "other",
      amount: 1,
      chargeDay: 25,
      sortOrder: 0,
    });
    const fixed = {
      ...common,
      source: "recurring_cost",
      recurringCostId: 1,
      ruleKind: "fixed",
      costGroup: "other",
      chargeDay: 25,
    } as const;
    await insert(fixed);
    await expect(insert(fixed)).rejects.toThrow();
    await insert({ ...common, source: "adhoc" });
    await insert({ ...common, source: "adhoc" });
    expect(await deps.db.select().from(settlementCostLines)).toHaveLength(3);
  });

  it("ステップ3の保存後に支出が増えると、下書き読込で残高の古さ（stale）を検知する", async () => {
    const { deps, cycle } = await setup();
    await startSettlement(deps);
    const saved = await updateStep3(deps, {
      ...emptyStep3,
      main: Yen.input.nonNegative(100_000).unwrap(),
    });
    expect(saved.isOk()).toBe(true);
    await deps.db.insert(categories).values({
      id: 1,
      name: "費用",
      budgetBoxId: 2,
      sortOrder: 0,
    });
    await deps.db.insert(expenses).values({
      cycleId: cycle.id,
      occurredOn: "2026-12-10",
      amount: 15,
      pointsUsed: 0,
      categoryId: 1,
      source: "web",
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const draft = (await getSettlementDraft(deps)).unwrap();
    expect(draft.stale).toBe(true);
    expect(draft.draft.balances?.balances.main).toBe(100_000);
  });

  it("完了済みの精算があれば明細0行でも初回扱いにせず、既存の精算を書き換えない", async () => {
    const { deps, cycle } = await setup();
    await deps.db.update(cycles).set({ closedAt: timestamp }).where(eq(cycles.id, cycle.id));
    const inserted = await deps.db
      .insert(settlements)
      .values({
        status: "completed",
        currentStep: 5,
        cycleId: cycle.id,
        salary: 10,
        balancesChangeCount: 0,
        nextVariableBudget: 0,
        netBalance: 10,
        chargedCostTotal: 0,
        previousOutflow: 0,
        expectedNetBalance: 10,
        unrecordedAmount: 0,
        flowSweep: 10,
        mainRequired: 0,
        totalSweep: 10,
        debitRefill: 0,
        extraRepayment: 0,
        savings: 10,
        startedAt: timestamp,
        completedAt: timestamp,
      })
      .returning({ id: settlements.id });
    const prevId = inserted[0]?.id ?? 0;
    await deps.db.insert(settlementBalances).values([
      { settlementId: prevId, place: "main", cardId: null, name: null, amount: 10 },
      { settlementId: prevId, place: "debit", cardId: null, name: null, amount: 0 },
      { settlementId: prevId, place: "suica", cardId: null, name: null, amount: 0 },
      { settlementId: prevId, place: "paypay", cardId: null, name: null, amount: 0 },
      { settlementId: prevId, place: "cash", cardId: null, name: null, amount: 0 },
    ]);
    await deps.db.insert(cycles).values({ openingNetBalance: 10, startedAt: timestamp });
    const view = (await startSettlement(deps)).unwrap();
    expect(view.isFirstSettlement).toBe(false);
    expect(view.draft.costLines).toEqual([]);
    expect(view.draft.cycleId).not.toBe(cycle.id);
    const completed = (
      await deps.db.select().from(settlements).where(eq(settlements.status, "completed"))
    )[0];
    if (!completed) throw new Error("履歴がありません");
    expect(completed.salary).toBe(10);
    await deps.db.insert(recurringCosts).values([
      { id: 1, name: "電気", kind: "variable", costGroup: "living", chargeDay: 25, sortOrder: 0 },
      { id: 2, name: "水道", kind: "occasional", costGroup: "living", chargeDay: 25, sortOrder: 1 },
      {
        id: 3,
        name: "年払い",
        kind: "annual_reserve",
        costGroup: "other",
        amount: 12,
        renewalMonth: 11,
        chargeDay: 25,
        sortOrder: 2,
      },
    ]);
    const row = { settlementId: completed.id, name: "費用", amount: 0, confirmed: 1, sortOrder: 0 };
    await deps.db.insert(settlementCostLines).values([
      { ...row, source: "adhoc" },
      {
        ...row,
        source: "recurring_cost",
        recurringCostId: 1,
        ruleKind: "variable",
        costGroup: "living",
        chargeDay: 25,
        amount: 100,
      },
      {
        ...row,
        source: "recurring_cost",
        recurringCostId: 2,
        ruleKind: "occasional",
        costGroup: "living",
        chargeDay: 25,
      },
    ]);
    const reopened = (await getSettlementDraft(deps)).unwrap();
    expect(reopened.previousActuals).toEqual([{ recurringCostId: 1, amount: 100 }]);
    expect(reopened.occasionalHints).toEqual([2]);
    expect(reopened.renewalReminders).toEqual([3]);
    const updated = await updateStep2(
      deps,
      [1, 2, 3].map((id) => ({
        kind: "recurring_cost",
        recurringCostId: Id.of<"RecurringCost">(id).unwrap(),
        amount: { entry: "manual", value: Yen.zero },
      })),
    );
    expect(updated.isOk()).toBe(true);
  });
});

describe("精算下書きの再開と割り込み", () => {
  it("最初の給料日より前の暦の下限では更新月ヒントを出さず、未確定の変動費行は保持する", async () => {
    const deps = buildDeps(jst("1900-01-01T08:00"));
    await setUp(deps, {
      defaultSalary: Yen.zero,
      payday: DayOfMonth.of(25).unwrap(),
      lunchDailyAmount: Yen.zero,
      otherCycleAmount: Yen.zero,
      firstCycleOtherAmount: Yen.zero,
      balances: emptyBalances,
    });
    await deps.db.insert(recurringCosts).values({
      id: 1,
      name: "変動",
      kind: "variable",
      costGroup: "living",
      chargeDay: 25,
      amount: 123,
      sortOrder: 0,
    });
    const view = (await startSettlement(deps)).unwrap();
    expect(view.renewalReminders).toEqual([]);
    expect(view.draft.costLines[0]).toMatchObject({
      state: "unconfirmed",
      source: { kind: "variable", id: 1 },
    });
  });

  it("初期行の書き込みが失敗した場合は下書きも作らない。競合で作成済みなら初期行を差し替えない", async () => {
    const { deps, cycle } = await setup();
    await deps.db.insert(recurringCosts).values({
      id: 1,
      name: "費用",
      kind: "fixed",
      costGroup: "other",
      chargeDay: 25,
      amount: 100,
      sortOrder: 0,
    });
    const dupLine = {
      state: "confirmed",
      source: {
        id: Id.of<"RecurringCost">(1).unwrap(),
        kind: "fixed",
        costGroup: "other",
        chargeDay: DayOfMonth.of(25).unwrap(),
      },
      name: NonEmptyText.of("費用").unwrap(),
      amount: Yen.input.nonNegative(100).unwrap(),
      edited: false,
    } as const;
    await expect(
      deps.settlements.startDraft(cycle.id, [dupLine, dupLine], jst(date)),
    ).rejects.toThrow();
    expect(await deps.db.select().from(settlements)).toEqual([]);
    const view = (await startSettlement(deps)).unwrap();
    await deps.settlements.startDraft(cycle.id, [], jst(date));
    expect((await deps.settlements.loadDraftContext())?.draft).toEqual(view.draft);
  });

  it("ステップ 3 の書き込み対象が途中で無くなったら、別の下書きに書かない", async () => {
    const { deps } = await setup();
    const draft = (await startSettlement(deps)).unwrap().draft;
    const result = await updateStep3(
      {
        ...deps,
        settlements: {
          ...deps.settlements,
          async saveDraft(...args: Parameters<typeof deps.settlements.saveDraft>) {
            await deps.db.batch([
              deps.db
                .delete(settlementCostLines)
                .where(eq(settlementCostLines.settlementId, draft.id)),
              deps.db
                .delete(settlementBalances)
                .where(eq(settlementBalances.settlementId, draft.id)),
              deps.db.delete(settlements).where(eq(settlements.id, draft.id)),
            ]);
            return deps.settlements.saveDraft(...args);
          },
        },
      },
      emptyStep3,
    );
    expect(result).toEqual(Result.err({ type: "DraftNotFound" }));
  });

  it("合計の上限は、HTTPの200行上限とは別にユースケースでも守る", async () => {
    const { deps } = await setup();
    await startSettlement(deps);
    const amount = Yen.input.nonNegative(Yen.inputLimit).unwrap();
    const expense = { kind: "adhoc", name: NonEmptyText.of("費用").unwrap(), amount } as const;
    const inputs = Array.from({ length: 10_001 }, () => expense);
    expect(await updateStep2(deps, inputs)).toEqual(
      Result.err({ type: "AboveTotalLimit", scope: "step2" }),
    );
  });
});

it("DB の読み取りで想定外の行を検証済みの値として扱わない", async () => {
  const { deps } = await setup();
  await deps.db.insert(recurringCosts).values({
    id: 1,
    name: "費用",
    kind: "fixed",
    costGroup: "other",
    chargeDay: 25,
    amount: 100,
    sortOrder: 0,
  });
  await startSettlement(deps);
  const row = (await deps.db.select().from(settlements))[0];
  const line = (await deps.db.select().from(settlementCostLines))[0];
  if (!row || !line) throw new Error("テスト用の行がありません");
  expect(readDraft({ ...row, currentStep: 5 }, [], [], []).currentStep).toBe(5);
  expect(() => readDraft({ ...row, currentStep: 6 }, [], [], [])).toThrow("current_step");
  expect(() => readCostLine({ ...line, confirmed: 1, amount: null })).toThrow("amount");
  expect(() => readCostLine({ ...line, source: "adhoc", confirmed: 0, amount: null })).toThrow(
    "未確定",
  );
  expect(() =>
    readCostLine({ ...line, source: "recurring_cost", recurringCostId: 1, ruleKind: null }),
  ).toThrow("区分");
  expect(() =>
    readCostLine({
      ...line,
      source: "recurring_cost",
      recurringCostId: null,
      ruleKind: "variable",
      costGroup: "other",
    }),
  ).toThrow("recurring_cost_id");
  expect(() => readBalances([])).toThrow(/settlement_balances に main がありません/);
  expect(() =>
    readBalances([
      { id: 1, settlementId: 1, place: "card", cardId: null, name: "Aカード", amount: 0 },
    ]),
  ).toThrow("settlement_balances.card_id");
  expect(() =>
    readCostLine({
      ...line,
      source: "recurring_cost",
      recurringCostId: 1,
      ruleKind: "annual_reserve",
      costGroup: "other",
      chargeDay: 25,
      renewalMonth: null,
      annualAmount: 12,
    }),
  ).toThrow("settlement_cost_lines.renewal_month");
  expect(() =>
    readCostLine({
      ...line,
      source: "recurring_cost",
      recurringCostId: 1,
      ruleKind: "annual_reserve",
      costGroup: "other",
      chargeDay: 25,
      renewalMonth: 11,
      annualAmount: null,
    }),
  ).toThrow("settlement_cost_lines.annual_amount");
});

describe("精算ユースケース・リポジトリの境界と年払い積立の引継ぎ", () => {
  const nonNeg = (n: number) => Yen.input.nonNegative(n).unwrap();
  const ack = { lowVariable: true, samePayPeriod: true, unrecorded: true };

  it("セットアップ前のステップ更新と取消は NotSetUp を返す", async () => {
    const deps = buildDeps(jst(date));
    expect(
      await updateStep1(deps, { salary: Yen.zero, extraIncome: Yen.zero, extraIncomeMemo: null }),
    ).toEqual(Result.err({ type: "NotSetUp" }));
    expect(await undoLastSettlement(deps)).toEqual(Result.err({ type: "NotSetUp" }));
  });

  it("ステップ3は複数カードの並び順が違っても組が同じなら cardsChanged にしない", async () => {
    const deps = buildDeps(jst(date));
    await setUp(deps, {
      defaultSalary: Yen.zero,
      payday: DayOfMonth.of(25).unwrap(),
      lunchDailyAmount: Yen.zero,
      otherCycleAmount: Yen.zero,
      firstCycleOtherAmount: Yen.zero,
      balances: {
        ...emptyBalances,
        cards: [
          { name: NonEmptyText.of("Aカード").unwrap(), unpaid: Yen.zero },
          { name: NonEmptyText.of("Bカード").unwrap(), unpaid: Yen.zero },
        ],
      },
    });
    await startSettlement(deps);
    const updated = await updateStep3(deps, {
      ...emptyStep3,
      cards: [
        { cardId: Id.of<"Card">(2).unwrap(), unpaid: Yen.zero },
        { cardId: Id.of<"Card">(1).unwrap(), unpaid: Yen.zero },
      ],
    });
    expect(updated.unwrap().cardsChanged).toBe(false);
  });

  it("年払い積立とチェック済み貯金振替を含む精算を確定して次期下書きへ引き継ぎ、手入力済みアーカイブ項目を再編集できる", async () => {
    const deps = buildDeps(jst(date));
    await setUp(deps, {
      defaultSalary: nonNeg(250_000),
      payday: DayOfMonth.of(25).unwrap(),
      lunchDailyAmount: Yen.zero,
      otherCycleAmount: nonNeg(50_000),
      firstCycleOtherAmount: nonNeg(20_000),
      balances: { ...emptyBalances, main: nonNeg(200_000), debit: nonNeg(20_000) },
    });
    await deps.db.insert(recurringCosts).values([
      {
        id: 1,
        name: "車検",
        kind: "annual_reserve",
        costGroup: "other",
        chargeDay: 25,
        renewalMonth: 12,
        amount: 12_000,
        sortOrder: 0,
      },
      {
        id: 2,
        name: "旧サブスク",
        kind: "fixed",
        costGroup: "subscription",
        chargeDay: 25,
        amount: 500,
        sortOrder: 1,
      },
    ]);
    await startSettlement(deps);
    await updateStep1(deps, {
      salary: nonNeg(100_000),
      extraIncome: Yen.zero,
      extraIncomeMemo: null,
    });
    const reserveId = Id.of<"RecurringCost">(1).unwrap();
    const fixedId = Id.of<"RecurringCost">(2).unwrap();
    await updateStep2(deps, [
      { kind: "recurring_cost", recurringCostId: reserveId, amount: { entry: "master" } },
      {
        kind: "recurring_cost",
        recurringCostId: fixedId,
        amount: { entry: "manual", value: nonNeg(600) },
      },
    ]);
    await deps.db
      .update(recurringCosts)
      .set({ archivedAt: timestamp })
      .where(eq(recurringCosts.id, 2));
    const editedArchived = await updateStep2(deps, [
      { kind: "recurring_cost", recurringCostId: reserveId, amount: { entry: "master" } },
      {
        kind: "recurring_cost",
        recurringCostId: fixedId,
        amount: { entry: "manual", value: nonNeg(700) },
      },
    ]);
    expect(editedArchived.unwrap().draft.costLines[1]).toMatchObject({ amount: 700, edited: true });
    await updateStep3(deps, {
      ...emptyStep3,
      main: nonNeg(300_000),
      debit: nonNeg(50_000),
    });
    const completed = (await completeSettlement(deps, ack)).unwrap();
    const history = (await listSettlements(deps)).unwrap();
    expect(history.settlements[0]?.input.costLines).toHaveLength(2);
    expect(history.settlements[0]?.input.costLines[0]).toMatchObject({
      source: {
        id: 1,
        kind: "annual_reserve",
        chargeAmount: 12_000,
        schedule: { intervalMonths: 12, renewalMonth: 12, renewalYear: null },
      },
    });
    const savingsTransfer = completed.transfers.find((t) => t.kind === "savings");
    if (!savingsTransfer) throw new Error("貯金の振替がありません");
    expect((await checkTransfer(deps, completed.id, savingsTransfer.id, true)).isOk()).toBe(true);
    const context = await deps.settlements.loadDraftContext();
    expect(context?.checkedOutflows).toMatchObject([
      { id: savingsTransfer.id, transfer: { kind: "savings" } },
    ]);
    expect(context?.reserveHistory.get(reserveId)).toHaveLength(1);
    expect((await startSettlement(deps)).isOk()).toBe(true);
  });

  it("完了済み精算に未確定の費用行があれば履歴読込で例外にする", async () => {
    const { deps } = await setup();
    await deps.db.insert(recurringCosts).values({
      id: 1,
      name: "電気",
      kind: "variable",
      costGroup: "other",
      chargeDay: 25,
      sortOrder: 0,
    });
    await startSettlement(deps);
    await updateStep1(deps, {
      salary: nonNeg(10_000),
      extraIncome: Yen.zero,
      extraIncomeMemo: null,
    });
    const varId = Id.of<"RecurringCost">(1).unwrap();
    await updateStep2(deps, [
      { kind: "recurring_cost", recurringCostId: varId, amount: { entry: "master" } },
    ]);
    await updateStep2(deps, [
      {
        kind: "recurring_cost",
        recurringCostId: varId,
        amount: { entry: "manual", value: nonNeg(100) },
      },
    ]);
    await updateStep3(deps, emptyStep3);
    expect((await completeSettlement(deps, ack)).isOk()).toBe(true);
    await env.DB.prepare("ALTER TABLE settlement_cost_lines RENAME TO saved_cost_lines").run();
    await env.DB.prepare(
      "CREATE VIEW settlement_cost_lines AS SELECT id, settlement_id, source, recurring_cost_id, rule_kind, cost_group, name, charge_day, renewal_month, annual_amount, NULL AS amount, 0 AS confirmed, 0 AS edited, sort_order, interval_months, renewal_year FROM saved_cost_lines",
    ).run();
    await expect(deps.settlements.listCompleted()).rejects.toThrow("未確定の行があります");
  });

  it("カード残高の合計超過・暦の上限・来月の変動費枠超過・前回外への振替合計超過を検知する", async () => {
    const { deps } = await setup();
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10001)
       INSERT INTO cards (name, sort_order, archived_at) SELECT 'C' || i, i, NULL FROM n`,
    ).run();
    deps.clock.set(jst("1900-01-10T09:00"));
    await startSettlement(deps);
    deps.clock.set(jst(date));
    expect(
      await updateStep3(deps, {
        ...emptyStep3,
        cards: [{ cardId: Id.of<"Card">(999_999).unwrap(), unpaid: Yen.zero }],
      }),
    ).toEqual(Result.err({ type: "CardSetChanged" }));
    const cardRows = await deps.db.select({ id: cards.id }).from(cards);
    const hugeCards = cardRows.map((c) => ({
      cardId: Id.of<"Card">(c.id).unwrap(),
      unpaid: nonNeg(Yen.inputLimit),
    }));
    expect(await updateStep3(deps, { ...emptyStep3, cards: hugeCards })).toEqual(
      Result.err({ type: "BalanceTotalOutOfRange" }),
    );
    await env.DB.prepare("UPDATE cards SET archived_at = '2026-12-10T00:00:00.000Z'").run();
    await updateStep1(deps, { salary: Yen.zero, extraIncome: Yen.zero, extraIncomeMemo: null });
    await updateStep2(deps, []);
    await updateStep3(deps, emptyStep3);
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10001)
       INSERT INTO budget_boxes (name, kind, amount, sort_order) SELECT '枠' || i, 'period', 100000000, i + 10 FROM n`,
    ).run();
    const overflowDraft = (await getSettlementDraft(deps)).unwrap();
    expect(overflowDraft.nextVariableBudget).toBeNull();
    expect(overflowDraft.preview.isErr() && overflowDraft.preview.error).toEqual([
      { type: "VariableBudgetOutOfRange" },
    ]);
    expect(await completeSettlement(deps, ack)).toEqual(
      Result.err({ type: "SettlementNotReady", errors: [{ type: "VariableBudgetOutOfRange" }] }),
    );
    await env.DB.prepare("DELETE FROM budget_boxes WHERE id > 2").run();
    deps.clock.set(jst("1900-01-10T09:00"));
    const completedAtMin = (await completeSettlement(deps, ack)).unwrap();
    expect(completedAtMin.payMonth).toBeNull();
    expect((await listSettlements(deps)).unwrap().settlements[0]?.payMonth).toBeNull();
    deps.clock.set(jst(date));
    const settled = (await deps.db.select({ id: settlements.id }).from(settlements))[0];
    if (!settled) throw new Error("完了済み精算がありません");
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10001)
       INSERT INTO settlement_transfers (settlement_id, kind, label, amount, checked_at, sort_order)
       SELECT ?, 'savings', NULL, 100000000, '2026-12-10T00:00:00.000Z', i FROM n`,
    )
      .bind(settled.id)
      .run();
    expect(await startSettlement(deps)).toEqual(Result.err({ type: "OutflowOutOfRange" }));
    await deps.db.delete(settlementTransfers);
    await startSettlement(deps);
    deps.clock.set(jst("9999-12-31T09:00"));
    expect(await getSettlementDraft(deps)).toEqual(Result.err({ type: "CalendarOutOfRange" }));
    await deps.db.delete(settlementBalances);
    await expect(deps.settlements.listCompleted()).rejects.toThrow(
      /settlement_balances に main がありません/,
    );
  });
});
