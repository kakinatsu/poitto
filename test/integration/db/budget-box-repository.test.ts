import { env } from "cloudflare:workers";
import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { Id } from "../../../src/domain/ids";
import { Yen } from "../../../src/domain/money/yen";
import { NonEmptyText } from "../../../src/domain/non-empty-text";
import { listBudgetBoxes, updateBudgetBoxes } from "../../../src/usecase/budget-box/budget-boxes";
import { setUp } from "../../../src/usecase/setup/set-up";
import { buildDeps, jst, useFreshDatabase } from "../deps";

useFreshDatabase();

const at = jst("2026-12-10T08:00");
const text = (s: string) => NonEmptyText.of(s).unwrap();
const id = (n: number) => Id.of<"BudgetBox">(n).unwrap();
const yen = (n: number) => Yen.input.nonNegative(n).unwrap();

const setUpDeps = async () => {
  const deps = buildDeps(at);
  await setUp(deps, {
    payday: DayOfMonth.of(25).unwrap(),
    defaultSalary: Yen.zero,
    lunchDailyAmount: yen(500),
    otherCycleAmount: yen(30_000),
    firstCycleOtherAmount: yen(20_000),
    firstCycleLunchWeekdays: null,
    balances: {
      main: Yen.zero,
      debit: Yen.zero,
      suica: Yen.zero,
      paypay: Yen.zero,
      cash: Yen.zero,
      cards: [],
    },
  });
  return deps;
};

describe("budgetBoxRepository・budgetBoxes ユースケース", () => {
  it("セットアップ前は NotSetUp", async () => {
    const deps = buildDeps(at);
    expect(await listBudgetBoxes(deps)).toEqual(Result.err({ type: "NotSetUp" }));
    expect(await updateBudgetBoxes(deps, [])).toEqual(Result.err({ type: "NotSetUp" }));
  });

  it("名前と額を更新でき、A↔B の名前入れ替えも成功する", async () => {
    const deps = await setUpDeps();
    const swapped = await updateBudgetBoxes(deps, [
      { id: id(1), name: text("それ以外"), amount: yen(700) },
      { id: id(2), name: text("昼ごはん"), amount: yen(40_000) },
    ]);
    expect(swapped.unwrap()).toEqual([
      { kind: "weekday", id: id(1), name: text("それ以外"), dailyAmount: 700 },
      { kind: "period", id: id(2), name: text("昼ごはん"), cycleAmount: 40_000 },
    ]);
    expect(await listBudgetBoxes(deps)).toEqual(swapped);
  });

  it("同じ版から始めた第 2 の更新を拒み、想定外の DB 失敗はそのまま投げる", async () => {
    const deps = await setUpDeps();
    const { revision } = await deps.budgetBoxes.snapshot();
    const writes = [
      { id: id(1), name: text("昼ごはん改"), amount: yen(600) },
      { id: id(2), name: text("それ以外改"), amount: yen(35_000) },
    ];
    expect((await deps.budgetBoxes.save(writes, revision)).isOk()).toBe(true);
    expect(await deps.budgetBoxes.save(writes, revision)).toEqual(
      Result.err({ type: "BudgetBoxesChanged" }),
    );

    await env.DB.prepare("DROP TRIGGER settings_budget_box_revision_guard").run();
    await env.DB.prepare(
      "CREATE TRIGGER boom_box BEFORE UPDATE OF budget_box_revision ON settings BEGIN SELECT RAISE(ABORT, 'boom'); END",
    ).run();
    await expect(deps.budgetBoxes.save(writes, revision + 1)).rejects.toThrow(/boom/);
  });
});
