import { Result } from "better-result";
import { asc, eq, sql } from "drizzle-orm";
import type { BudgetBox, BudgetBoxWrite } from "../../domain/budget/budget-box";
import type { BudgetBoxRepository } from "../../usecase/ports";
import { type Database, failedWith, onlyRow } from "../client";
import { readId, readInputAmount, readText } from "../column-codec";
import { budgetBoxes, settings } from "../schema";

type Row = typeof budgetBoxes.$inferSelect;

export const readBudgetBox = (row: Row): BudgetBox => {
  const id = readId<"BudgetBox">(row.id, "budget_boxes.id");
  const name = readText(row.name, "budget_boxes.name");
  const amount = readInputAmount(row.amount, "budget_boxes.amount");
  switch (row.kind) {
    case "weekday":
      return { kind: "weekday", id, name, dailyAmount: amount };
    case "period":
      return { kind: "period", id, name, cycleAmount: amount };
  }
};

export const budgetBoxRepository = (db: Database): BudgetBoxRepository => {
  const listQuery = () =>
    db.select().from(budgetBoxes).orderBy(asc(budgetBoxes.sortOrder), asc(budgetBoxes.id));

  const list = async (): Promise<readonly BudgetBox[]> => (await listQuery()).map(readBudgetBox);

  return {
    list,
    async snapshot() {
      const [rows, revisions] = await db.batch([
        listQuery(),
        db.select({ revision: settings.budgetBoxRevision }).from(settings),
      ]);
      const { revision } = onlyRow(revisions, "settings.budget_box_revision");
      return { boxes: rows.map(readBudgetBox), revision };
    },
    async save(writes: readonly BudgetBoxWrite[], revision: number) {
      const updatedIds = writes.map((w) => w.id);
      const written = writes.map((w) => w.name).join("");
      const bump = db.update(settings).set({ budgetBoxRevision: revision + 1 });
      // UNIQUE は 1 文ごとに確かめられるので、名前の入れ替え（A↔B）に備えていったん仮の名前へ逃がす。
      const release = db
        .update(budgetBoxes)
        .set({
          name: sql`char(1) || ${budgetBoxes.id} || char(1) || (SELECT group_concat(${budgetBoxes.name}, '') FROM ${budgetBoxes}) || ${written}`,
        })
        .where(
          sql`${budgetBoxes.id} IN (SELECT value FROM json_each(${JSON.stringify(updatedIds)}))`,
        );
      const statements = writes.map((w) =>
        db
          .update(budgetBoxes)
          .set({ name: w.name, amount: w.amount })
          .where(eq(budgetBoxes.id, w.id)),
      );
      try {
        await db.batch([bump, release, ...statements]);
      } catch (error) {
        if (failedWith(error, "budget_boxes_changed")) {
          return Result.err({ type: "BudgetBoxesChanged" });
        }
        throw error;
      }
      return Result.ok(await list());
    },
  };
};
