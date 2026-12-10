import { Result } from "better-result";
import { isNull } from "drizzle-orm";
import type { OpenCycle } from "../../domain/cycle/cycle";
import type { InitialSetup } from "../../domain/settings/settings";
import type { SetupRepository, SetupState } from "../../usecase/ports";
import { type Database, failedWith, onlyRow } from "../client";
import { readId, readInputAmount, readInstant, writeInstant } from "../column-codec";
import { cycles, settings } from "../schema";
import { readSettings, settingsColumns } from "../settings-row";

type CycleRow = typeof cycles.$inferSelect;

export const readOpenCycle = (row: CycleRow): OpenCycle => ({
  status: "open",
  id: readId<"Cycle">(row.id, "cycles.id"),
  startedAt: readInstant(row.startedAt, "cycles.started_at"),
  debitOpeningBalance: readInputAmount(row.debitOpeningBalance, "cycles.debit_opening_balance"),
  variableBudget: readInputAmount(row.variableBudget, "cycles.variable_budget"),
  debitChangeCount: row.debitChangeCount,
});

export const setupRepository = (db: Database): SetupRepository => {
  const load = async (): Promise<SetupState | null> => {
    const [settingsRows, cycleRows] = await db.batch([
      db.select().from(settings).limit(1),
      db.select().from(cycles).where(isNull(cycles.closedAt)).limit(1),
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
    return { settings: readSettings(settingsRow), cycle: readOpenCycle(cycleRow) };
  };

  return {
    load,
    async setUp(setup: InitialSetup) {
      const now = writeInstant(setup.cycle.startedAt);
      try {
        const [settingsRows, cycleRows] = await db.batch([
          db
            .insert(settings)
            .values({ id: 1, ...settingsColumns(setup.settings, setup.cycle.startedAt) })
            .returning(),
          db
            .insert(cycles)
            .values({
              startedAt: now,
              debitOpeningBalance: setup.cycle.debitOpeningBalance,
              variableBudget: setup.cycle.variableBudget,
            })
            .returning(),
        ]);
        // 書いた行を読み戻して返す。書いた値と DB の値（CHECK を通った値）が同じであることも、ここで確かめる
        return Result.ok({
          settings: readSettings(onlyRow(settingsRows, "insert settings")),
          cycle: readOpenCycle(onlyRow(cycleRows, "insert cycles")),
        });
      } catch (error) {
        // 設定は 1 行だけ（id = 1）、開いているサイクルも 1 件だけなので、2 回目は UNIQUE 制約で失敗する。
        // バッチ全体が取り消されるので、片方だけ書かれることはない
        if (failedWith(error, "UNIQUE constraint failed")) {
          return Result.err({ type: "AlreadySetUp" } as const);
        }
        throw error;
      }
    },
  };
};
