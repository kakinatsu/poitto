import { asc, eq, inArray, sql } from "drizzle-orm";
import type { Category, CategoryWrite } from "../../domain/category/category";
import type { CategoryRepository } from "../../usecase/ports";
import type { Database } from "../client";
import {
  readFlag,
  readId,
  readInputAmount,
  readInstant,
  readText,
  writeInstant,
} from "../column-codec";
import { categories } from "../schema";

type CategoryRow = typeof categories.$inferSelect;

const readCategory = (row: CategoryRow): Category => ({
  id: readId<"Category">(row.id, "categories.id"),
  name: readText(row.name, "categories.name"),
  defaultPaymentKind: row.defaultPaymentKind,
  cycleLimit:
    row.cycleLimit === null ? null : readInputAmount(row.cycleLimit, "categories.cycle_limit"),
  countsTowardDailyCap: readFlag(row.countsTowardDailyCap, "categories.counts_toward_daily_cap"),
  archivedAt:
    row.archivedAt === null ? null : readInstant(row.archivedAt, "categories.archived_at"),
});

const columns = (write: CategoryWrite) => ({
  name: write.fields.name,
  defaultPaymentKind: write.fields.defaultPaymentKind,
  cycleLimit: write.fields.cycleLimit,
  countsTowardDailyCap: write.fields.countsTowardDailyCap ? 1 : 0,
  sortOrder: write.sortOrder,
  archivedAt: write.fields.archivedAt === null ? null : writeInstant(write.fields.archivedAt),
});

export const categoryRepository = (db: Database): CategoryRepository => {
  const statement = (write: CategoryWrite) => {
    switch (write.kind) {
      case "insert":
        return db.insert(categories).values(columns(write));
      case "update":
        return db.update(categories).set(columns(write)).where(eq(categories.id, write.id));
    }
  };

  const list = async (): Promise<readonly Category[]> => {
    // 並び順が同じなら（送らなかったアーカイブ済みは並び順を変えない）、作った順にする
    const rows = await db
      .select()
      .from(categories)
      .orderBy(asc(categories.sortOrder), asc(categories.id));
    return rows.map(readCategory);
  };

  return {
    list,
    async save(writes) {
      const updatedIds = writes.flatMap((w) => (w.kind === "update" ? [w.id] : []));
      // UNIQUE は 1 文ごとに確かめられるので、名前の入れ替え（A↔B）をそのまま書くと途中で重複する。
      // そこで、更新する行の名前をいったん重ならない仮の名前にしてから、更新・追加の順に書く。
      // 仮の名前は制御文字で始めるので、利用者の入力（前後の空白を除いた名前）とは重ならない
      const release = db
        .update(categories)
        .set({ name: sql`char(1) || ${categories.id}` })
        .where(inArray(categories.id, updatedIds));
      const statements = [
        ...writes.filter((w) => w.kind === "update"),
        ...writes.filter((w) => w.kind === "insert"),
      ].map(statement);
      if (statements.length > 0) {
        // 途中で失敗したら、仮の名前を含めてすべて取り消されるよう、1 回のバッチ（トランザクション）で書く
        await db.batch([release, ...statements]);
      }
      return list();
    },
  };
};
