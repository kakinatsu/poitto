import { Result } from "better-result";
import { asc, eq, isNull, sql } from "drizzle-orm";
import type { CycleBudgetBox } from "../../domain/budget/budget-box";
import type { OpenCycle } from "../../domain/cycle/cycle";
import type { InitialSetup } from "../../domain/settings/settings";
import type { SetupRepository, SetupState } from "../../usecase/ports";
import { type Database, failedWith, onlyRow } from "../client";
import {
  readBounded,
  readId,
  readInputAmount,
  readInstant,
  readSignedBounded,
  writeInstant,
} from "../column-codec";
import { budgetBoxes, cards, cycleBudgetBoxes, cycles, settings } from "../schema";
import { readSettings, settingsColumns } from "../settings-row";
import { readBudgetBox } from "./budget-box-repository";
import { readCard } from "./card-repository";

type CycleRow = typeof cycles.$inferSelect;
type CycleBoxRow = typeof cycleBudgetBoxes.$inferSelect;

export const readCycleBudgetBox = (row: CycleBoxRow): CycleBudgetBox => {
  const budgetBoxId = readId<"BudgetBox">(row.budgetBoxId, "cycle_budget_boxes.budget_box_id");
  const cycleAmount = readBounded(row.cycleAmount, "cycle_budget_boxes.cycle_amount");
  switch (row.kind) {
    case "weekday":
      return {
        kind: "weekday",
        budgetBoxId,
        dailyAmount: readInputAmount(
          row.dailyAmount ?? Number.NaN,
          "cycle_budget_boxes.daily_amount",
        ),
        cycleAmount,
      };
    case "period":
      return { kind: "period", budgetBoxId, cycleAmount };
  }
};

export const readOpenCycle = (row: CycleRow, boxRows: readonly CycleBoxRow[]): OpenCycle => ({
  status: "open",
  id: readId<"Cycle">(row.id, "cycles.id"),
  startedAt: readInstant(row.startedAt, "cycles.started_at"),
  openingNetBalance: readSignedBounded(row.openingNetBalance, "cycles.opening_net_balance"),
  expenseChangeCount: row.expenseChangeCount,
  boxes: boxRows.map(readCycleBudgetBox),
});

export const setupRepository = (db: Database): SetupRepository => {
  const load = async (): Promise<SetupState | null> => {
    const [settingsRows, cycleRows, boxRows] = await db.batch([
      db.select().from(settings).limit(1),
      db.select().from(cycles).where(isNull(cycles.closedAt)).limit(1),
      db
        .select({ box: cycleBudgetBoxes })
        .from(cycleBudgetBoxes)
        .innerJoin(cycles, eq(cycles.id, cycleBudgetBoxes.cycleId))
        .innerJoin(budgetBoxes, eq(budgetBoxes.id, cycleBudgetBoxes.budgetBoxId))
        .where(isNull(cycles.closedAt))
        .orderBy(asc(budgetBoxes.sortOrder), asc(budgetBoxes.id)),
    ]);
    const settingsRow = settingsRows[0];
    if (settingsRow === undefined) {
      return null;
    }
    const cycleRow = cycleRows[0];
    if (cycleRow === undefined) {
      // 設定と初回サイクルは同じバッチで作るので、片方だけあるのは想定外（schema §3.1）
      throw new Error("設定はあるが、開いているサイクルがありません");
    }
    return {
      settings: readSettings(settingsRow),
      cycle: readOpenCycle(
        cycleRow,
        boxRows.map((entry) => entry.box),
      ),
    };
  };

  return {
    load,
    async setUp(setup: InitialSetup) {
      const now = writeInstant(setup.cycle.startedAt);
      const { lunch, other } = setup.budgetBoxes;
      try {
        const [settingsRows, boxRows, , cycleRows, , cardRows, cycleBoxRows] = await db.batch([
          db
            .insert(settings)
            .values({ id: 1, ...settingsColumns(setup.settings, setup.cycle.startedAt) })
            .returning(),
          db
            .insert(budgetBoxes)
            .values([
              { name: lunch.name, kind: "weekday", amount: lunch.dailyAmount, sortOrder: 0 },
              { name: other.name, kind: "period", amount: other.cycleAmount, sortOrder: 1 },
            ])
            .returning(),
          db
            .insert(cards)
            .select(
              sql`SELECT NULL, value, key, NULL FROM json_each(${JSON.stringify(setup.cards)})`,
            ),
          db
            .insert(cycles)
            .values({
              startedAt: now,
              openingNetBalance: setup.cycle.openingNetBalance,
            })
            .returning(),
          db.insert(cycleBudgetBoxes).select(
            sql`SELECT c.id, b.id, b.kind,
              CASE WHEN b.kind = 'weekday' THEN b.amount ELSE NULL END,
              CASE WHEN b.sort_order = 0 THEN ${setup.cycle.lunchCycleAmount} ELSE ${setup.cycle.otherCycleAmount} END
            FROM cycles c CROSS JOIN budget_boxes b
            WHERE c.closed_at IS NULL`,
          ),
          db.select().from(cards).orderBy(asc(cards.sortOrder), asc(cards.id)),
          db
            .select({ box: cycleBudgetBoxes })
            .from(cycleBudgetBoxes)
            .innerJoin(cycles, eq(cycles.id, cycleBudgetBoxes.cycleId))
            .innerJoin(budgetBoxes, eq(budgetBoxes.id, cycleBudgetBoxes.budgetBoxId))
            .where(isNull(cycles.closedAt))
            .orderBy(asc(budgetBoxes.sortOrder), asc(budgetBoxes.id)),
        ]);
        const sortedBoxes = [...boxRows].sort((a, b) => a.sortOrder - b.sortOrder);
        return Result.ok({
          settings: readSettings(onlyRow(settingsRows, "insert settings")),
          budgetBoxes: sortedBoxes.map(readBudgetBox),
          cards: cardRows.map(readCard),
          cycle: readOpenCycle(
            onlyRow(cycleRows, "insert cycles"),
            cycleBoxRows.map((entry) => entry.box),
          ),
        });
      } catch (error) {
        if (failedWith(error, "UNIQUE constraint failed")) {
          return Result.err({ type: "AlreadySetUp" } as const);
        }
        throw error;
      }
    },
  };
};
