// 結合テストで、本物のリポジトリとローカルの D1 を組み立てる（coding-guide §5.1：モックに差し替えない）。
// 時計だけは、テストから進められるものにする。
import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach } from "vitest";
import { database } from "../../src/db/client";
import { budgetBoxRepository } from "../../src/db/repositories/budget-box-repository";
import { cardRepository } from "../../src/db/repositories/card-repository";
import { categoryRepository } from "../../src/db/repositories/category-repository";
import { dashboardRepository } from "../../src/db/repositories/dashboard-repository";
import { expenseRepository } from "../../src/db/repositories/expense-repository";
import { planRepository } from "../../src/db/repositories/plan-repository";
import { recordRepository } from "../../src/db/repositories/record-repository";
import { recurringCostRepository } from "../../src/db/repositories/recurring-cost-repository";
import { reminderRepository } from "../../src/db/repositories/reminder-repository";
import { settingsRepository } from "../../src/db/repositories/settings-repository";
import { settlementRepository } from "../../src/db/repositories/settlement-repository";
import { setupRepository } from "../../src/db/repositories/setup-repository";
import { statementRepository } from "../../src/db/repositories/statement-repository";
import { Instant } from "../../src/domain/calendar/instant";
import type { Clock } from "../../src/usecase/ports";

/** 各テストの前に空の D1 へマイグレーションを当て、後で消す。reset() が無いと前のテストの行が残る（Issue #18） */
export const useFreshDatabase = (): void => {
  beforeEach(async () => {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  });
  afterEach(async () => {
    await reset();
  });
};

/** JST の日時から時刻を作る（例：jst("2026-12-10T09:00") は 2026-12-10 09:00 JST） */
export const jst = (local: string): Instant => Instant.of(Date.parse(`${local}:00+09:00`)).unwrap();

/** テストから進められる時計 */
export const testClock = (start: Instant): Clock & { set(at: Instant): void } => {
  const state = { now: start };
  return {
    now: () => state.now,
    set: (at) => {
      state.now = at;
    },
  };
};

export const buildDeps = (start: Instant) => {
  const db = database(env.DB);
  return {
    db,
    clock: testClock(start),
    reminders: reminderRepository(db),
    setup: setupRepository(db),
    budgetBoxes: budgetBoxRepository(db),
    cards: cardRepository(db),
    categories: categoryRepository(db),
    expenses: expenseRepository(db),
    records: recordRepository(db),
    recurringCosts: recurringCostRepository(db),
    settings: settingsRepository(db),
    settlements: settlementRepository(db),
    dashboard: dashboardRepository(db),
    plan: planRepository(db),
    statements: statementRepository(db),
  };
};
