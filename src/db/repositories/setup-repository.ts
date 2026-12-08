import { Result } from "better-result";
import { isNull } from "drizzle-orm";
import { DayOfMonth, OffsetDays } from "../../domain/calendar/payday";
import type { OpenCycle } from "../../domain/cycle/cycle";
import { RatioBp } from "../../domain/money/ratio-bp";
import { Yen } from "../../domain/money/yen";
import type { InitialSetup, Settings } from "../../domain/settings/settings";
import type { SweepRule } from "../../domain/settlement/sweep-rule";
import type { SetupRepository, SetupState } from "../../usecase/ports";
import { type Database, failedWith, onlyRow } from "../client";
import {
  readFlag,
  readId,
  readInputAmount,
  readInstant,
  readText,
  valid,
  writeInstant,
} from "../column-codec";
import { cycles, settings } from "../schema";

type SettingsRow = typeof settings.$inferSelect;
type CycleRow = typeof cycles.$inferSelect;

/** 配分ルールの 3 列から、ドメインの配分ルールを作る（schema §3.1 の表全体の CHECK と同じ組み合わせ） */
export const readSweepRule = (row: SettingsRow): SweepRule => {
  switch (row.sweepRule) {
    case "savings_only":
      return { kind: "savings_only" };
    case "fixed":
      return {
        kind: "fixed",
        label: readText(row.sweepRepayLabel, "settings.sweep_repay_label"),
        amount: valid(
          Yen.input.positive(row.sweepRepayFixed ?? Number.NaN),
          "settings.sweep_repay_fixed",
        ),
      };
    case "ratio":
      return {
        kind: "ratio",
        label: readText(row.sweepRepayLabel, "settings.sweep_repay_label"),
        ratio: valid(
          RatioBp.of(row.sweepRepayRatioBp ?? Number.NaN),
          "settings.sweep_repay_ratio_bp",
        ),
      };
  }
};

export const sweepRuleColumns = (rule: SweepRule) => {
  switch (rule.kind) {
    case "savings_only":
      return { sweepRepayLabel: null, sweepRepayFixed: null, sweepRepayRatioBp: null };
    case "fixed":
      return { sweepRepayLabel: rule.label, sweepRepayFixed: rule.amount, sweepRepayRatioBp: null };
    case "ratio":
      return { sweepRepayLabel: rule.label, sweepRepayFixed: null, sweepRepayRatioBp: rule.ratio };
  }
};

export const readSettings = (row: SettingsRow): Settings => ({
  payday: valid(DayOfMonth.of(row.payday), "settings.payday"),
  reminderOffsetDays: valid(OffsetDays.of(row.reminderOffsetDays), "settings.reminder_offset_days"),
  defaultSalary: readInputAmount(row.defaultSalary, "settings.default_salary"),
  variableBudget: readInputAmount(row.variableBudget, "settings.variable_budget"),
  dailyCapAmount:
    row.dailyCapAmount === null
      ? null
      : readInputAmount(row.dailyCapAmount, "settings.daily_cap_amount"),
  pushEnabled: readFlag(row.pushEnabled, "settings.push_enabled"),
  externalPaymentLabel: readText(row.externalPaymentLabel, "settings.external_payment_label"),
  shortcutDefaultCategoryId:
    row.shortcutDefaultCategoryId === null
      ? null
      : readId<"Category">(row.shortcutDefaultCategoryId, "settings.shortcut_default_category_id"),
  sweepRule: readSweepRule(row),
});

const readOpenCycle = (row: CycleRow): OpenCycle => ({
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
      const s = setup.settings;
      const now = writeInstant(setup.cycle.startedAt);
      try {
        const [settingsRows, cycleRows] = await db.batch([
          db
            .insert(settings)
            .values({
              id: 1,
              defaultSalary: s.defaultSalary,
              variableBudget: s.variableBudget,
              dailyCapAmount: s.dailyCapAmount,
              payday: s.payday,
              reminderOffsetDays: s.reminderOffsetDays,
              pushEnabled: Number(s.pushEnabled),
              externalPaymentLabel: s.externalPaymentLabel,
              shortcutDefaultCategoryId: s.shortcutDefaultCategoryId,
              sweepRule: s.sweepRule.kind,
              ...sweepRuleColumns(s.sweepRule),
              updatedAt: now,
            })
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
