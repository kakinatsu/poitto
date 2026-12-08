// 初回セットアップ（要件 §5.9）を、本物のリポジトリとローカルの D1 で確かめる

import { env } from "cloudflare:workers";
import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { Yen } from "../../../src/domain/money/yen";
import type { SetUpAnswers } from "../../../src/domain/settings/settings";
import { requireSetup } from "../../../src/usecase/setup/require-setup";
import { setUp } from "../../../src/usecase/setup/set-up";
import { buildDeps, jst, useFreshDatabase } from "../deps";

useFreshDatabase();

const answers: SetUpAnswers = {
  payday: DayOfMonth.of(25).unwrap(),
  defaultSalary: Yen.input.nonNegative(250_000).unwrap(),
  variableBudget: Yen.input.nonNegative(50_000).unwrap(),
  debitOpeningBalance: Yen.input.nonNegative(20_000).unwrap(),
};

describe("setUp（要件 §5.9）", () => {
  it("セットアップ前は NotSetUp。済ませると、設定と開いた初回サイクルが読める", async () => {
    const deps = buildDeps(jst("2026-12-10T09:00"));
    expect(await requireSetup(deps.setup)).toEqual(Result.err({ type: "NotSetUp" }));

    const result = await setUp(deps, answers);
    const expected = {
      settings: {
        payday: 25,
        reminderOffsetDays: 3,
        defaultSalary: 250_000,
        variableBudget: 50_000,
        dailyCapAmount: null,
        pushEnabled: false,
        externalPaymentLabel: "Suica",
        shortcutDefaultCategoryId: null,
        sweepRule: { kind: "savings_only" },
      },
      cycle: {
        status: "open",
        id: 1,
        startedAt: jst("2026-12-10T09:00"),
        debitOpeningBalance: 20_000,
        variableBudget: 20_000,
        debitChangeCount: 0,
      },
    };
    expect(result).toEqual(Result.ok(expected));
    expect(await requireSetup(deps.setup)).toEqual(Result.ok(expected));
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
});

describe("setUp の想定外の失敗", () => {
  it("UNIQUE 制約以外の失敗は、AlreadySetUp にせず例外のままにする（api で 500 にする）", async () => {
    const deps = buildDeps(jst("2026-12-10T09:00"));
    await env.DB.prepare("DROP TABLE debit_top_ups").run();
    await env.DB.prepare("DROP TABLE expenses").run();
    await env.DB.prepare("DROP TABLE cycles").run();
    await expect(setUp(deps, answers)).rejects.toThrow(/no such table/);
  });

  it("設定だけがあり、開いているサイクルが無い状態は想定外として例外にする", async () => {
    const deps = buildDeps(jst("2026-12-10T09:00"));
    await setUp(deps, answers);
    await env.DB.prepare("UPDATE cycles SET closed_at = '2026-12-11T00:00:00.000Z'").run();
    await expect(requireSetup(deps.setup)).rejects.toThrow(/開いているサイクル/);
  });
});
