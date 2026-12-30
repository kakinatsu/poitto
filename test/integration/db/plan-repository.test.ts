import { env } from "cloudflare:workers";
import { Result } from "better-result";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { cycles, recurringCosts, settlementCostLines, settlements } from "../../../src/db/schema";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { Id } from "../../../src/domain/ids";
import { Yen } from "../../../src/domain/money/yen";
import { getPlan, previewPlan, updatePlan } from "../../../src/usecase/plan/monthly-plan";
import { setUp } from "../../../src/usecase/setup/set-up";
import { buildDeps, jst, useFreshDatabase } from "../deps";

useFreshDatabase();

const at = jst("2026-12-30T09:00");
const yen = (n: number) => Yen.input.nonNegative(n).unwrap();
const boxId = (n: number) => Id.of<"BudgetBox">(n).unwrap();

const setUpDeps = async (start = jst("2026-12-28T09:00")) => {
  const deps = buildDeps(start);
  await setUp(deps, {
    payday: DayOfMonth.of(25).unwrap(),
    defaultSalary: yen(250_000),
    lunchDailyAmount: yen(600),
    otherCycleAmount: yen(38_000),
    firstCycleOtherAmount: yen(20_000),
    balances: {
      main: yen(100_000),
      debit: yen(20_000),
      suica: Yen.zero,
      paypay: Yen.zero,
      cash: Yen.zero,
      cards: [],
    },
  });
  deps.clock.set(at);
  return deps;
};

describe("planRepository・monthly-plan ユースケース", () => {
  it("セットアップ前は getPlan / previewPlan / updatePlan すべて NotSetUp", async () => {
    const deps = buildDeps(at);
    const input = { defaultSalary: yen(250_000), budgetBoxes: [] };
    expect(await getPlan(deps)).toEqual(Result.err({ type: "NotSetUp" }));
    expect(await previewPlan(deps, input)).toEqual(Result.err({ type: "NotSetUp" }));
    expect(await updatePlan(deps, input)).toEqual(Result.err({ type: "NotSetUp" }));
  });

  it("previewPlan は保存せずに計算結果を返し、updatePlan は給料と枠の額をまとめて保存する", async () => {
    const deps = await setUpDeps();
    const initial = (await getPlan(deps)).unwrap();
    expect(initial.previousActual).toBeNull();
    expect(initial.plan.salary).toBe(250_000);
    expect(initial.plan.surplus).toBe(200_000);

    const preview = (
      await previewPlan(deps, {
        defaultSalary: yen(280_000),
        budgetBoxes: [
          { id: boxId(1), amount: yen(700) },
          { id: boxId(2), amount: yen(40_000) },
        ],
      })
    ).unwrap();
    expect(preview.plan.salary).toBe(280_000);
    expect(preview.plan.surplus).toBe(280_000 - 14_000 - 40_000);

    // プレビューでは DB は変わらない
    const afterPreview = (await getPlan(deps)).unwrap();
    expect(afterPreview.plan.salary).toBe(250_000);
    expect(afterPreview.budgetBoxes).toEqual(initial.budgetBoxes);

    // updatePlan でまとめて保存される
    const updated = (
      await updatePlan(deps, {
        defaultSalary: yen(260_000),
        budgetBoxes: [
          { id: boxId(1), amount: yen(500) },
          { id: boxId(2), amount: yen(30_000) },
        ],
      })
    ).unwrap();
    expect(updated.plan.salary).toBe(260_000);
    expect(updated.plan.surplus).toBe(260_000 - 10_000 - 30_000);
    const reloaded = (await getPlan(deps)).unwrap();
    expect(reloaded.plan.salary).toBe(260_000);
    expect(reloaded.budgetBoxes).toEqual([
      { kind: "weekday", id: boxId(1), name: reloaded.budgetBoxes[0]?.name, dailyAmount: 500 },
      { kind: "period", id: boxId(2), name: reloaded.budgetBoxes[1]?.name, cycleAmount: 30_000 },
    ]);
  });

  it("save が古い revision で BudgetBoxesChanged になったとき、給料も枠の額も変わらない", async () => {
    const deps = await setUpDeps();
    const before = await deps.plan.load();
    expect(before).not.toBeNull();
    if (before === null) return;

    const first = await deps.plan.save({
      defaultSalary: yen(260_000),
      budgetBoxes: [
        { id: boxId(1), amount: yen(700) },
        { id: boxId(2), amount: yen(40_000) },
      ],
      revision: before.budgetBoxRevision,
      now: at,
    });
    expect(first.isOk()).toBe(true);

    // 同じ revision で上書きしようとすると失敗し、どちらも変わらない
    const stale = await deps.plan.save({
      defaultSalary: yen(999_999),
      budgetBoxes: [
        { id: boxId(1), amount: yen(9_999) },
        { id: boxId(2), amount: yen(99_999) },
      ],
      revision: before.budgetBoxRevision,
      now: at,
    });
    expect(stale).toEqual(Result.err({ type: "BudgetBoxesChanged" }));

    const after = await deps.plan.load();
    expect(after?.settings.defaultSalary).toBe(260_000);
    expect(
      after?.budgetBoxes.map((b) => (b.kind === "weekday" ? b.dailyAmount : b.cycleAmount)),
    ).toEqual([700, 40_000]);

    // 想定外の DB 例外はそのまま投げる
    await env.DB.prepare("DROP TRIGGER settings_budget_box_revision_guard").run();
    await env.DB.prepare(
      "CREATE TRIGGER boom_plan BEFORE UPDATE OF budget_box_revision ON settings BEGIN SELECT RAISE(ABORT, 'boom'); END",
    ).run();
    await expect(
      deps.plan.save({
        defaultSalary: yen(270_000),
        budgetBoxes: [
          { id: boxId(1), amount: yen(800) },
          { id: boxId(2), amount: yen(45_000) },
        ],
        revision: before.budgetBoxRevision + 1,
        now: at,
      }),
    ).rejects.toThrow(/boom/);
  });

  it("破損データ（開いているサイクル不在・確定精算に未確定行）を例外で検出する", async () => {
    const deps = await setUpDeps();
    await deps.db.insert(recurringCosts).values({
      id: 1,
      name: "電気代",
      costGroup: "living",
      kind: "variable",
      amount: null,
      renewalMonth: null,
      chargeDay: 15,
      sortOrder: 0,
      archivedAt: null,
    });
    await deps.db.insert(settlements).values({
      id: 1,
      cycleId: 1,
      status: "completed",
      currentStep: 5,
      salary: 250_000,
      extraIncome: 0,
      extraIncomeMemo: null,
      balancesChangeCount: 0,
      nextVariableBudget: 50_000,
      netBalance: 100_000,
      chargedCostTotal: 0,
      previousOutflow: 0,
      expectedNetBalance: 100_000,
      unrecordedAmount: 0,
      flowSweep: 0,
      mainRequired: 0,
      totalSweep: 0,
      debitRefill: 0,
      extraRepayment: 0,
      savings: 0,
      startedAt: "2026-12-28T00:00:00.000Z",
      completedAt: "2026-12-29T00:00:00.000Z",
      payMonth: 202612,
    });
    await deps.db.insert(settlementCostLines).values({
      settlementId: 1,
      source: "recurring_cost",
      recurringCostId: 1,
      ruleKind: "variable",
      costGroup: "living",
      name: "電気代",
      chargeDay: 15,
      renewalMonth: null,
      annualAmount: null,
      amount: null,
      confirmed: 0,
      edited: 0,
      sortOrder: 0,
    });
    await expect(deps.plan.load()).rejects.toThrow("未確定の行があります");

    await deps.db
      .update(cycles)
      .set({ closedAt: "2026-12-29T00:00:00.000Z" })
      .where(eq(cycles.id, 1));
    await expect(deps.plan.load()).rejects.toThrow("開いているサイクルがありません");
  });
});
