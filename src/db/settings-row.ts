import type { Instant } from "../domain/calendar/instant";
import { DayOfMonth, OffsetDays } from "../domain/calendar/payday";
import { RatioBp } from "../domain/money/ratio-bp";
import { Yen } from "../domain/money/yen";
import type { Settings } from "../domain/settings/settings";
import type { SweepRule } from "../domain/settlement/sweep-rule";
import { readFlag, readId, readInputAmount, readText, valid, writeInstant } from "./column-codec";
import type { settings } from "./schema";

type SettingsRow = typeof settings.$inferSelect;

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

export const settingsColumns = (s: Settings, now: Instant) => ({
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
  updatedAt: writeInstant(now),
});
