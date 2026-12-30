import { Result } from "better-result";
import { asc, eq } from "drizzle-orm";
import { IntervalMonths } from "../../domain/calendar/month";
import { DayOfMonth } from "../../domain/calendar/payday";
import type {
  RecurringCostDetails,
  RecurringCostEntry,
  RecurringCostWrite,
} from "../../domain/recurring-cost/recurring-cost";
import type { RecurringCostRepository } from "../../usecase/ports";
import { type Database, failedWith, onlyRow } from "../client";
import {
  readId,
  readInputAmount,
  readInstant,
  readPositiveInputAmount,
  readReserveSchedule,
  readText,
  valid,
  writeInstant,
} from "../column-codec";
import { recurringCosts, settings } from "../schema";

type Row = typeof recurringCosts.$inferSelect;

const readDetails = (row: Row): RecurringCostDetails => {
  const common = {
    name: readText(row.name, "recurring_costs.name"),
    costGroup: row.costGroup,
    chargeDay: valid(DayOfMonth.of(row.chargeDay), "recurring_costs.charge_day"),
  };
  switch (row.kind) {
    case "fixed":
      return {
        ...common,
        kind: row.kind,
        amount: readInputAmount(row.amount ?? Number.NaN, "recurring_costs.amount"),
      };
    case "annual_reserve":
      return {
        ...common,
        kind: row.kind,
        chargeAmount: readPositiveInputAmount(row.amount ?? Number.NaN, "recurring_costs.amount"),
        schedule: readReserveSchedule(row, "recurring_costs"),
      };
    case "variable":
    case "occasional":
      return {
        ...common,
        kind: row.kind,
        referenceAmount:
          row.amount === null ? null : readInputAmount(row.amount, "recurring_costs.amount"),
      };
  }
};

export const readRecurringCostEntry = (row: Row): RecurringCostEntry => ({
  ...readDetails(row),
  id: readId<"RecurringCost">(row.id, "recurring_costs.id"),
  archivedAt:
    row.archivedAt === null ? null : readInstant(row.archivedAt, "recurring_costs.archived_at"),
});

const amountOf = (cost: RecurringCostDetails): Row["amount"] => {
  switch (cost.kind) {
    case "fixed":
      return cost.amount;
    case "annual_reserve":
      return cost.chargeAmount;
    case "variable":
    case "occasional":
      return cost.referenceAmount;
  }
};

const columns = ({ details, archivedAt, sortOrder }: RecurringCostWrite) => ({
  name: details.name,
  costGroup: details.costGroup,
  kind: details.kind,
  amount: amountOf(details),
  renewalMonth: details.kind === "annual_reserve" ? details.schedule.renewalMonth : null,
  intervalMonths:
    details.kind === "annual_reserve" ? details.schedule.intervalMonths : IntervalMonths.annual,
  renewalYear: details.kind === "annual_reserve" ? details.schedule.renewalYear : null,
  chargeDay: details.chargeDay,
  sortOrder,
  archivedAt: archivedAt === null ? null : writeInstant(archivedAt),
});

export const recurringCostRepository = (db: Database): RecurringCostRepository => {
  const listQuery = () =>
    db.select().from(recurringCosts).orderBy(asc(recurringCosts.sortOrder), asc(recurringCosts.id));

  const list = async () => (await listQuery()).map(readRecurringCostEntry);

  const statement = (write: RecurringCostWrite) => {
    switch (write.operation) {
      case "insert":
        return db.insert(recurringCosts).values(columns(write));
      case "update":
        return db.update(recurringCosts).set(columns(write)).where(eq(recurringCosts.id, write.id));
    }
  };

  return {
    list,
    async snapshot() {
      const [rows, revisions] = await db.batch([
        listQuery(),
        db.select({ revision: settings.recurringCostRevision }).from(settings),
      ]);
      return {
        costs: rows.map(readRecurringCostEntry),
        revision: onlyRow(revisions, "settings.recurring_cost_revision").revision,
      };
    },
    async save(writes, revision) {
      // 一覧の版の照合と保存を同一バッチで行う。
      const bump = db.update(settings).set({ recurringCostRevision: revision + 1 });
      try {
        await db.batch([bump, ...writes.map(statement)]);
      } catch (error) {
        if (failedWith(error, "recurring_costs_changed")) {
          return Result.err({ type: "RecurringCostsChanged" });
        }
        throw error;
      }
      return Result.ok(await list());
    },
  };
};
