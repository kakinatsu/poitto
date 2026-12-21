// 初回セットアップ（要件 §5.9）を、本物のリポジトリとローカルの D1 で確かめる

import { env } from "cloudflare:workers";
import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { readCycleBudgetBox } from "../../../src/db/repositories/setup-repository";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { Yen } from "../../../src/domain/money/yen";
import { NonEmptyText } from "../../../src/domain/non-empty-text";
import type { SetUpAnswers } from "../../../src/domain/settings/settings";
import { requireSetup } from "../../../src/usecase/setup/require-setup";
import { setUp } from "../../../src/usecase/setup/set-up";
import { buildDeps, jst, useFreshDatabase } from "../deps";

useFreshDatabase();

const yen = (n: number) => Yen.input.nonNegative(n).unwrap();
const answers: SetUpAnswers = {
  payday: DayOfMonth.of(25).unwrap(),
  defaultSalary: yen(250_000),
  lunchDailyAmount: yen(600),
  otherCycleAmount: yen(30_000),
  firstCycleOtherAmount: yen(20_000),
  firstCycleLunchWeekdays: null,
  balances: {
    main: yen(100_000),
    debit: yen(20_000),
    suica: yen(3_000),
    paypay: yen(2_000),
    cash: yen(5_000),
    cards: [{ name: NonEmptyText.of("Aカード").unwrap(), unpaid: yen(12_000) }],
  },
};

describe("setUp（要件 §5.9）", () => {
  it("セットアップ前は NotSetUp。済ませると、設定・枠・カード・初回サイクルが読める", async () => {
    const deps = buildDeps(jst("2026-12-10T09:00"));
    expect(await requireSetup(deps.setup)).toEqual(Result.err({ type: "NotSetUp" }));

    const result = await setUp(deps, answers);
    const settings = {
      payday: 25,
      reminderOffsetDays: 3,
      defaultSalary: 250_000,
      pushEnabled: false,
      shortcutDefaultCategoryId: null,
      sweepRule: { kind: "savings_only" },
    };
    const cycle = {
      status: "open",
      id: 1,
      startedAt: jst("2026-12-10T09:00"),
      openingNetBalance: 118_000,
      expenseChangeCount: 0,
      boxes: [
        { kind: "weekday", budgetBoxId: 1, dailyAmount: 600, cycleAmount: 7_200 },
        { kind: "period", budgetBoxId: 2, cycleAmount: 20_000 },
      ],
    };
    expect(result).toEqual(
      Result.ok({
        settings,
        budgetBoxes: [
          { kind: "weekday", id: 1, name: "昼ごはん", dailyAmount: 600 },
          { kind: "period", id: 2, name: "それ以外", cycleAmount: 30_000 },
        ],
        cards: [{ id: 1, name: "Aカード", archivedAt: null }],
        cycle,
      }),
    );
    expect(await requireSetup(deps.setup)).toEqual(Result.ok({ settings, cycle }));
  });

  it("2 回目は AlreadySetUp で、最初の設定とサイクルを変えない", async () => {
    const deps = buildDeps(jst("2026-12-10T09:00"));
    await setUp(deps, answers);
    deps.clock.set(jst("2026-12-11T09:00"));
    const second = await setUp(deps, { ...answers, payday: DayOfMonth.of(10).unwrap() });
    expect(second).toEqual(Result.err({ type: "AlreadySetUp" }));
    const state = (await requireSetup(deps.setup)).unwrap();
    expect(state.settings.payday).toBe(25);
    expect(state.cycle.startedAt).toBe(jst("2026-12-10T09:00"));
  });

  it("初期残高の合計が 1兆円を超えると AboveTotalLimit で拒む", async () => {
    const deps = buildDeps(jst("2026-12-10T09:00"));
    const cards = Array.from({ length: 10_001 }, (_, i) => ({
      name: NonEmptyText.of(`カード${i}`).unwrap(),
      unpaid: yen(100_000_000),
    }));
    expect(await setUp(deps, { ...answers, balances: { ...answers.balances, cards } })).toEqual(
      Result.err({ type: "AboveTotalLimit" }),
    );
  });
});

describe("setUp の想定外の失敗", () => {
  it("UNIQUE 制約以外の失敗は、AlreadySetUp にせず例外のままにする（api で 500 にする）", async () => {
    const deps = buildDeps(jst("2026-12-10T09:00"));
    await env.DB.prepare("DROP TABLE expenses").run();
    await env.DB.prepare("DROP TABLE cycle_budget_boxes").run();
    await env.DB.prepare("DROP TABLE reflection_deliveries").run();
    await env.DB.prepare("DROP TABLE settlements").run();
    await env.DB.prepare("DROP TABLE cycles").run();
    await expect(setUp(deps, answers)).rejects.toThrow(/no such table/);
  });

  it("設定だけがあり、開いているサイクルが無い状態は想定外として例外にする", async () => {
    const deps = buildDeps(jst("2026-12-10T09:00"));
    await setUp(deps, answers);
    await env.DB.prepare("UPDATE cycles SET closed_at = '2026-12-11T00:00:00.000Z'").run();
    await expect(requireSetup(deps.setup)).rejects.toThrow(/開いているサイクル/);
    expect(() =>
      readCycleBudgetBox({
        cycleId: 1,
        budgetBoxId: 1,
        kind: "weekday",
        dailyAmount: null,
        cycleAmount: 0,
      }),
    ).toThrow(/daily_amount/);
  });
});
