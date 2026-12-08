// 暦週の終わりの境界（db/repositories/expense-repository.ts の weekEnd）。
// SQLite の date('9999-12-27', '+6 days') は NULL を返すので、打ち切らないと最終週の支出が集計から漏れる

import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { PlainDate } from "../../../src/domain/calendar/plain-date";
import { Id } from "../../../src/domain/ids";
import { Yen } from "../../../src/domain/money/yen";
import { setUp } from "../../../src/usecase/setup/set-up";
import { buildDeps, jst, useFreshDatabase } from "../deps";

useFreshDatabase();

const date = (y: number, m: number, d: number) => PlainDate.of(y, m, d).unwrap();

/** セットアップして、1日キャップの対象のカテゴリを 1 つ作り、発生日を直接指定した支出を入れる */
const prepare = async (expenses: readonly (readonly [string, number])[]) => {
  const deps = buildDeps(jst("2026-12-10T09:00"));
  await setUp(deps, {
    payday: DayOfMonth.of(25).unwrap(),
    defaultSalary: Yen.input.nonNegative(250_000).unwrap(),
    variableBudget: Yen.input.nonNegative(50_000).unwrap(),
    debitOpeningBalance: null,
  });
  await env.DB.prepare(
    "INSERT INTO categories (id, name, default_payment_kind, counts_toward_daily_cap, sort_order) VALUES (1, '食費', 'debit', 1, 0)",
  ).run();
  for (const [occurredOn, amount] of expenses) {
    await env.DB.prepare(
      "INSERT INTO expenses (cycle_id, occurred_on, amount, category_id, payment_kind, source, created_at, updated_at) VALUES (1, ?, ?, 1, 'debit', 'web', 'x', 'x')",
    )
      .bind(occurredOn, amount)
      .run();
  }
  return deps;
};

describe("暦週の終わりの境界", () => {
  it("最終週（9999-12-27〜9999-12-31）の支出も、週の合計に入る", async () => {
    const deps = await prepare([
      ["9999-12-26", 1],
      ["9999-12-27", 100],
      ["9999-12-31", 200],
    ]);
    const weekStart = date(9999, 12, 27);
    expect(await deps.expenses.weekTotal(weekStart)).toBe(300);
    const totals = await deps.dashboard.loadTotals(
      Id.of<"Cycle">(1).unwrap(),
      date(9999, 12, 31),
      weekStart,
    );
    expect(totals.dailyCapWeek).toBe(300);
    expect(totals.dailyCapToday).toBe(200);
  });

  it("ふつうの週は、月曜から日曜までの 7 日を数える", async () => {
    const deps = await prepare([
      ["2026-12-06", 1],
      ["2026-12-07", 10],
      ["2026-12-13", 20],
      ["2026-12-14", 1_000],
    ]);
    expect(await deps.expenses.weekTotal(date(2026, 12, 7))).toBe(30);
  });
});
