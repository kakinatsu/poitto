import { Result } from "better-result";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  categories,
  cycles,
  expenses,
  recurringCosts,
  settlementCostLines,
  settlements,
} from "../../../src/db/schema";
import { readCostLine, readDraft } from "../../../src/db/settlement-draft-row";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { Id } from "../../../src/domain/ids";
import { Yen } from "../../../src/domain/money/yen";
import { NonEmptyText } from "../../../src/domain/non-empty-text";
import { preStartLine } from "../../../src/domain/recurring-cost/cost-line";
import {
  getSettlementDraft,
  startSettlement,
  updateSettlementStep,
} from "../../../src/usecase/settlement/settlement-draft";
import { setUp } from "../../../src/usecase/setup/set-up";
import { buildDeps, jst, useFreshDatabase } from "../deps";

useFreshDatabase();
const date = "2026-12-10T08:00";
const timestamp = "2026-12-09T23:00:00.000Z";
const setup = async () => {
  const deps = buildDeps(jst(date));
  const initial = await setUp(deps, {
    defaultSalary: Yen.zero,
    payday: DayOfMonth.of(25).unwrap(),
    variableBudget: Yen.zero,
    debitOpeningBalance: null,
  });
  return { deps, cycle: initial.unwrap().cycle };
};

describe("精算下書きの DB 制約と境界", () => {
  it("確定済みと下書きの列の混在、片側だけの残高・外部払いを拒む", async () => {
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
      { ...draft, debitActualBalance: 0 },
      { ...draft, externalActual: 0 },
      { ...draft, currentStep: 2.5 },
    ]) {
      await expect(deps.db.insert(settlements).values(invalid)).rejects.toThrow();
    }
    expect(await deps.db.select().from(settlements)).toEqual([]);
  });

  it("同じ定期支出または pre_start の複数行を拒み、臨時行は複数置ける", async () => {
    const { deps } = await setup();
    const view = (await startSettlement(deps)).unwrap();
    const settlementId = view.draft.id;
    const common = { settlementId, name: "費用", amount: 1, confirmed: 1, sortOrder: 1 };
    const insert = (values: typeof settlementCostLines.$inferInsert) =>
      deps.db.insert(settlementCostLines).values(values);
    await expect(insert({ ...common, source: "pre_start" })).rejects.toThrow();
    await expect(
      insert({ ...common, source: "adhoc", confirmed: 0, amount: null }),
    ).rejects.toThrow();
    await expect(insert({ ...common, source: "recurring_cost" })).rejects.toThrow();
    await deps.db
      .insert(recurringCosts)
      .values({ id: 1, name: "費用", kind: "fixed", costGroup: "other", amount: 1, sortOrder: 0 });
    const fixed = {
      ...common,
      source: "recurring_cost",
      recurringCostId: 1,
      ruleKind: "fixed",
      costGroup: "other",
    } as const;
    await insert(fixed);
    await expect(insert(fixed)).rejects.toThrow();
    await insert({ ...common, source: "adhoc" });
    await insert({ ...common, source: "adhoc" });
    expect(await deps.db.select().from(settlementCostLines)).toHaveLength(4);
  });

  it("ステップ4の検証から保存までの間に外部払いが増えても、DB側で保存を止める", async () => {
    const { deps, cycle } = await setup();
    const view = (await startSettlement(deps)).unwrap();
    await deps.db.insert(categories).values({
      id: 1,
      name: "費用",
      defaultPaymentKind: "external",
      countsTowardDailyCap: 0,
      sortOrder: 0,
    });
    await deps.db.insert(expenses).values({
      cycleId: cycle.id,
      occurredOn: "2026-12-10",
      amount: 15,
      categoryId: 1,
      paymentKind: "external",
      source: "web",
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const written = await deps.settlements.saveDraft(view.draft.id, cycle.id, {
      step: 4,
      recordedTotal: view.totals.externalRecordedTotal,
      actual: Yen.zero,
    });
    expect(written).toBe(false);
    const snapshot = await deps.settlements.loadDraftContext();
    expect(snapshot?.totals.externalRecordedTotal).toBe(15);
    expect(snapshot?.draft?.external).toBeNull();
    expect(snapshot?.draft?.currentStep).toBe(1);
  });

  it("完了済みの精算があれば明細0行でも初回扱いにせず、既存の精算を書き換えない", async () => {
    const { deps, cycle } = await setup();
    await deps.db.update(cycles).set({ closedAt: timestamp }).where(eq(cycles.id, cycle.id));
    await deps.db.insert(settlements).values({
      status: "completed",
      currentStep: 6,
      cycleId: cycle.id,
      salary: 10,
      debitActualBalance: 0,
      debitBalanceChangeCount: 0,
      externalRecordedTotal: 0,
      externalActual: 0,
      nextVariableBudget: 0,
      debitSpent: 0,
      unrecordedAmount: 0,
      mainSurplus: 10,
      variableSurplus: 0,
      totalSweep: 10,
      debitRefill: 0,
      extraRepayment: 0,
      savings: 10,
      startedAt: timestamp,
      completedAt: timestamp,
    });
    await deps.db
      .insert(cycles)
      .values({ debitOpeningBalance: 0, variableBudget: 0, startedAt: timestamp });
    const view = (await startSettlement(deps)).unwrap();
    expect(view.isFirstSettlement).toBe(false);
    expect(view.draft.costLines).toEqual([]);
    expect(view.draft.cycleId).not.toBe(cycle.id);
    // 明細がない実績の履歴は失わない。その後の履歴参照も実テーブルの行で検証する。
    const completed = (
      await deps.db.select().from(settlements).where(eq(settlements.status, "completed"))
    )[0];
    if (!completed) throw new Error("履歴がありません");
    expect(completed.salary).toBe(10);
    await deps.db.insert(recurringCosts).values([
      { id: 1, name: "電気", kind: "variable", costGroup: "living", sortOrder: 0 },
      { id: 2, name: "水道", kind: "occasional", costGroup: "living", sortOrder: 1 },
      {
        id: 3,
        name: "年払い",
        kind: "annual_reserve",
        costGroup: "other",
        amount: 12,
        renewalMonth: 11,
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
        amount: 100,
      },
      {
        ...row,
        source: "recurring_cost",
        recurringCostId: 2,
        ruleKind: "occasional",
        costGroup: "living",
      },
    ]);
    const reopened = (await getSettlementDraft(deps)).unwrap();
    expect(reopened.previousActuals).toEqual([{ recurringCostId: 1, amount: 100 }]);
    expect(reopened.occasionalHints).toEqual([2]);
    expect(reopened.renewalReminders).toEqual([3]);
    const updated = await updateSettlementStep(deps, {
      step: 2,
      inputs: [1, 2, 3].map((id) => ({
        kind: "recurring_cost",
        id: Id.of<"RecurringCost">(id).unwrap(),
        amount: null,
      })),
    });
    expect(updated.isOk()).toBe(true);
  });
});

describe("精算下書きの再開と割り込み", () => {
  it("最初の給料日より前の暦の下限では更新月ヒントを出さず、未確定の変動費行は保持する", async () => {
    const deps = buildDeps(jst("1900-01-01T08:00"));
    await setUp(deps, {
      defaultSalary: Yen.zero,
      payday: DayOfMonth.of(25).unwrap(),
      variableBudget: Yen.zero,
      debitOpeningBalance: null,
    });
    await deps.db.insert(recurringCosts).values({
      id: 1,
      name: "変動",
      kind: "variable",
      costGroup: "living",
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
    const pre = preStartLine(null);
    await expect(deps.settlements.startDraft(cycle.id, [pre, pre], jst(date))).rejects.toThrow();
    expect(await deps.db.select().from(settlements)).toEqual([]);
    const view = (await startSettlement(deps)).unwrap();
    await deps.settlements.startDraft(cycle.id, [], jst(date));
    expect((await deps.settlements.loadDraftContext())?.draft).toEqual(view.draft);
  });

  it("外部払いの照合後に増えた場合は、再集計した最新値を返す", async () => {
    const { deps, cycle } = await setup();
    await deps.db.insert(categories).values({
      id: 1,
      name: "費用",
      defaultPaymentKind: "external",
      countsTowardDailyCap: 0,
      sortOrder: 0,
    });
    await startSettlement(deps);
    const result = await updateSettlementStep(
      {
        ...deps,
        settlements: {
          ...deps.settlements,
          async saveDraft(...args) {
            await deps.db.insert(expenses).values({
              cycleId: cycle.id,
              occurredOn: "2026-12-10",
              amount: 15,
              categoryId: 1,
              paymentKind: "external",
              source: "web",
              createdAt: timestamp,
              updatedAt: timestamp,
            });
            return deps.settlements.saveDraft(...args);
          },
        },
      },
      { step: 4, actual: Yen.zero, recordedTotal: Yen.zero },
    );
    expect(result).toEqual(Result.err({ type: "ExternalTotalChanged", latest: 15 }));
  });

  it.each([3, 4])(
    "ステップ %i の書き込み対象が途中で無くなったら、別の下書きに書かない",
    async (step) => {
      const { deps } = await setup();
      const draft = (await startSettlement(deps)).unwrap().draft;
      const result = await updateSettlementStep(
        {
          ...deps,
          settlements: {
            ...deps.settlements,
            async saveDraft(...args) {
              await deps.db.batch([
                deps.db
                  .delete(settlementCostLines)
                  .where(eq(settlementCostLines.settlementId, draft.id)),
                deps.db.delete(settlements).where(eq(settlements.id, draft.id)),
              ]);
              return deps.settlements.saveDraft(...args);
            },
          },
        },
        step === 3
          ? { step: 3, balance: Yen.zero }
          : { step: 4, actual: Yen.zero, recordedTotal: Yen.zero },
      );
      expect(result).toEqual(Result.err({ type: "DraftNotFound" }));
    },
  );

  it("合計の上限は、HTTPの200行上限とは別にユースケースでも守る", async () => {
    const { deps } = await setup();
    await startSettlement(deps);
    const amount = Yen.input.nonNegative(Yen.inputLimit).unwrap();
    const expense = { kind: "adhoc", name: NonEmptyText.of("費用").unwrap(), amount } as const;
    const inputs = [
      { kind: "pre_start", amount: null } as const,
      ...Array.from({ length: 10_001 }, () => expense),
    ];
    expect(await updateSettlementStep(deps, { step: 2, inputs })).toEqual(
      Result.err({ type: "AboveTotalLimit", scope: "step2" }),
    );
  });
});

it("DB の読み取りで想定外の行を検証済みの値として扱わない", async () => {
  const { deps } = await setup();
  await startSettlement(deps);
  const row = (await deps.db.select().from(settlements))[0];
  const line = (await deps.db.select().from(settlementCostLines))[0];
  if (!row || !line) throw new Error("テスト用の行がありません");
  expect(readDraft({ ...row, currentStep: 6 }, []).currentStep).toBe(6);
  expect(() => readDraft({ ...row, currentStep: 7 }, [])).toThrow("current_step");
  expect(() => readCostLine({ ...line, confirmed: 1, amount: null })).toThrow("amount");
  expect(() => readCostLine({ ...line, source: "adhoc" })).toThrow("未確定");
  expect(() => readCostLine({ ...line, source: "recurring_cost", recurringCostId: 1 })).toThrow(
    "区分",
  );
  expect(() =>
    readCostLine({ ...line, source: "recurring_cost", ruleKind: "variable", costGroup: "other" }),
  ).toThrow("recurring_cost_id");
});
