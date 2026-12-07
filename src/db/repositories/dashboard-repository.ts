import { and, eq, gte, lte, type SQL, sql } from "drizzle-orm";
import type { CycleTotal } from "../../domain/budget/dashboard";
import type { CategoryId } from "../../domain/ids";
import type { DashboardRepository } from "../../usecase/ports";
import { type Database, onlyRow } from "../client";
import { readBounded, readId, writeDate } from "../column-codec";
import { categories, debitTopUps, expenses } from "../schema";
import { amountTotal } from "./expense-repository";

export const dashboardRepository = (db: Database): DashboardRepository => ({
  async loadTotals(cycleId, today, weekStart) {
    const start = writeDate(weekStart);
    const dailyCapTotal = (from: SQL | string, to: SQL | string) =>
      db
        .select({ total: amountTotal })
        .from(expenses)
        .innerJoin(categories, eq(expenses.categoryId, categories.id))
        .where(
          and(
            eq(categories.countsTowardDailyCap, 1),
            gte(expenses.occurredOn, from),
            lte(expenses.occurredOn, to),
          ),
        );
    // 読み取りだけを 1 回の往復にまとめる
    const [byKind, topUps, byCategory, todayRows, weekRows] = await db.batch([
      db
        .select({ paymentKind: expenses.paymentKind, total: amountTotal })
        .from(expenses)
        .where(eq(expenses.cycleId, cycleId))
        .groupBy(expenses.paymentKind),
      db
        .select({ total: sql<number>`cast(total(${debitTopUps.amount}) as integer)` })
        .from(debitTopUps)
        .where(eq(debitTopUps.cycleId, cycleId)),
      db
        .select({ categoryId: expenses.categoryId, total: amountTotal })
        .from(expenses)
        .where(eq(expenses.cycleId, cycleId))
        .groupBy(expenses.categoryId),
      dailyCapTotal(writeDate(today), writeDate(today)),
      // 今週はサイクルの境目をまたぐので、発生日で数える（schema §4.2）
      dailyCapTotal(start, sql`date(${start}, '+6 days')`),
    ]);
    const kindTotal = (kind: "debit" | "external"): CycleTotal =>
      readBounded(byKind.find((r) => r.paymentKind === kind)?.total ?? 0, "sum(expenses.amount)");
    return {
      debitRecordedTotal: kindTotal("debit"),
      externalRecordedTotal: kindTotal("external"),
      topUpTotal: readBounded(onlyRow(topUps, "top-up total").total, "sum(debit_top_ups.amount)"),
      spentByCategory: new Map<CategoryId, CycleTotal>(
        byCategory.map((r) => [
          readId<"Category">(r.categoryId, "expenses.category_id"),
          readBounded(r.total, "sum(expenses.amount)"),
        ]),
      ),
      dailyCapToday: readBounded(
        onlyRow(todayRows, "daily cap today").total,
        "sum(expenses.amount)",
      ),
      dailyCapWeek: readBounded(onlyRow(weekRows, "daily cap week").total, "sum(expenses.amount)"),
    };
  },
});
