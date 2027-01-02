import { and, asc, eq, type SQL, sql } from "drizzle-orm";
import type { Yen } from "../../domain/money/yen";
import { type BudgetLeftover, budgetLeftover } from "../../domain/settlement/budget-leftover";
import type { Database } from "../client";
import { readBounded, readId, readText, valid } from "../column-codec";
import { budgetBoxes, cycleBudgetBoxes, settlements } from "../schema";

/**
 * 精算が完了したサイクルの、枠ごとの額と支出合計。枠は画面と同じ並び順で返す。
 * 支出がどの枠に入るかは、いまのカテゴリの割り当てで決める。
 * 「貯金から出す」の印を付けた支出は除く（要件 §5.1）。
 */
export const selectBoxSpending = (db: Database, condition?: SQL) =>
  db
    .select({
      cycleId: cycleBudgetBoxes.cycleId,
      budgetBoxId: cycleBudgetBoxes.budgetBoxId,
      name: budgetBoxes.name,
      cycleAmount: cycleBudgetBoxes.cycleAmount,
      spent: sql<number>`(SELECT coalesce(sum(e.amount), 0)
        FROM expenses e JOIN categories c ON c.id = e.category_id
        WHERE e.cycle_id = ${cycleBudgetBoxes.cycleId}
          AND c.budget_box_id = ${cycleBudgetBoxes.budgetBoxId}
          AND e.from_savings = 0)`,
    })
    .from(cycleBudgetBoxes)
    .innerJoin(budgetBoxes, eq(budgetBoxes.id, cycleBudgetBoxes.budgetBoxId))
    .innerJoin(settlements, eq(settlements.cycleId, cycleBudgetBoxes.cycleId))
    .where(and(eq(settlements.status, "completed"), condition))
    .orderBy(asc(budgetBoxes.sortOrder), asc(budgetBoxes.id));

type BoxSpendingRow = Awaited<ReturnType<typeof selectBoxSpending>>[number];

/** 読み出した行のうち、指定したサイクルの分から予算の余りを求める */
export const readBudgetLeftover = (
  rows: readonly BoxSpendingRow[],
  cycleId: number,
  unrecordedAmount: Yen,
): BudgetLeftover =>
  valid(
    budgetLeftover(
      rows
        .filter((row) => row.cycleId === cycleId)
        .map((row) => ({
          budgetBoxId: readId<"BudgetBox">(row.budgetBoxId, "cycle_budget_boxes.budget_box_id"),
          name: readText(row.name, "budget_boxes.name"),
          cycleAmount: readBounded(row.cycleAmount, "cycle_budget_boxes.cycle_amount"),
          spent: readBounded(row.spent, "expenses.amount"),
        })),
      unrecordedAmount,
    ),
    "settlements.budget_leftover",
  );
