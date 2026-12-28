import { and, eq, sql } from "drizzle-orm";
import type { BoxUsage } from "../../domain/budget/dashboard";
import type { BudgetBoxId } from "../../domain/ids";
import type { DashboardRepository } from "../../usecase/ports";
import type { Database } from "../client";
import { onlyRow } from "../client";
import { readBounded, readDate, readId, writeDate } from "../column-codec";
import { categories, expenses } from "../schema";

export const dashboardRepository = (db: Database): DashboardRepository => ({
  async loadUsage(cycleId, today, weekStart) {
    const todayIso = writeDate(today);
    const weekStartIso = writeDate(weekStart);
    const regularInCycle = and(eq(expenses.cycleId, cycleId), eq(expenses.fromSavings, 0));
    const totalsQuery = db
      .select({
        budgetBoxId: categories.budgetBoxId,
        cycleTotal: sql<number>`coalesce(sum(${expenses.amount}), 0)`,
        todayTotal: sql<number>`coalesce(sum(CASE WHEN ${expenses.occurredOn} = ${todayIso} THEN ${expenses.amount} ELSE 0 END), 0)`,
        sinceWeekStartTotal: sql<number>`coalesce(sum(CASE WHEN ${expenses.occurredOn} >= ${weekStartIso} THEN ${expenses.amount} ELSE 0 END), 0)`,
      })
      .from(expenses)
      .innerJoin(categories, eq(categories.id, expenses.categoryId))
      .where(regularInCycle)
      .groupBy(categories.budgetBoxId);
    const byDateQuery = db
      .select({
        budgetBoxId: categories.budgetBoxId,
        occurredOn: expenses.occurredOn,
        total: sql<number>`sum(${expenses.amount})`,
      })
      .from(expenses)
      .innerJoin(categories, eq(categories.id, expenses.categoryId))
      .where(regularInCycle)
      .groupBy(categories.budgetBoxId, expenses.occurredOn);
    const fromSavingsQuery = db
      .select({ total: sql<number>`coalesce(sum(${expenses.amount}), 0)` })
      .from(expenses)
      .where(and(eq(expenses.cycleId, cycleId), eq(expenses.fromSavings, 1)));
    // 3 つの集計の間に支出が増えて食い違わないよう、同じバッチで読む
    const [rows, dateRows, fromSavingsRows] = await db.batch([
      totalsQuery,
      byDateQuery,
      fromSavingsQuery,
    ]);
    const usage = new Map<BudgetBoxId, BoxUsage>();
    for (const row of rows) {
      usage.set(readId<"BudgetBox">(row.budgetBoxId, "categories.budget_box_id"), {
        cycleTotal: readBounded(row.cycleTotal, "expenses.amount"),
        todayTotal: readBounded(row.todayTotal, "expenses.amount"),
        sinceWeekStartTotal: readBounded(row.sinceWeekStartTotal, "expenses.amount"),
        byDate: new Map(
          dateRows
            .filter((dateRow) => dateRow.budgetBoxId === row.budgetBoxId)
            .map((dateRow) => [
              readDate(dateRow.occurredOn, "expenses.occurred_on"),
              readBounded(dateRow.total, "expenses.amount"),
            ]),
        ),
      });
    }
    const fromSavingsTotal = readBounded(
      onlyRow(fromSavingsRows, "fromSavingsTotal").total,
      "expenses.amount",
    );
    return { usage, fromSavingsTotal };
  },
});
