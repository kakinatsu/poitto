import { Result } from "better-result";
import { asc, eq, sql } from "drizzle-orm";
import type { Category, CategoryWrite } from "../../domain/category/category";
import type { CategoryRepository } from "../../usecase/ports";
import { type Database, failedWith, onlyRow } from "../client";
import {
  readFlag,
  readId,
  readInputAmount,
  readInstant,
  readText,
  writeInstant,
} from "../column-codec";
import { categories, settings } from "../schema";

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

  // 並び順が同じなら（送らなかったアーカイブ済みは並び順を変えない）、作った順にする
  const listQuery = () =>
    db.select().from(categories).orderBy(asc(categories.sortOrder), asc(categories.id));

  const list = async (): Promise<readonly Category[]> => (await listQuery()).map(readCategory);

  return {
    list,
    async snapshot() {
      // 一覧と版を 1 回のバッチ（トランザクション）で読み、同じ時点の値にする
      const [rows, revisions] = await db.batch([
        listQuery(),
        db.select({ revision: settings.categoryRevision }).from(settings),
      ]);
      const { revision } = onlyRow(revisions, "settings.category_revision");
      return { categories: rows.map(readCategory), revision };
    },
    async save(writes, revision) {
      const updatedIds = writes.flatMap((w) => (w.kind === "update" ? [w.id] : []));
      // UNIQUE は 1 文ごとに確かめられるので、名前の入れ替え（A↔B）をそのまま書くと途中で重複する。
      // そこで、更新する行の名前をいったん重ならない仮の名前にしてから、更新・追加の順に書く。
      // 仮の名前は「char(1) || id || char(1)」に、保存済みのすべての名前と、これから書くすべての名前をつないだもの。
      // - どの保存済みの名前・書く名前よりも長いので、それらと重ならない（契約の名前は制御文字も通すので、
      //   制御文字で始めるだけでは、送らなかったアーカイブ済みの名前と重なりうる）
      // - 先頭の id で、仮の名前どうしも重ならない
      const written = writes.map((w) => w.fields.name).join("");
      const release = db
        .update(categories)
        .set({
          name: sql`char(1) || ${categories.id} || char(1) || (SELECT group_concat(${categories.name}, '') FROM ${categories}) || ${written}`,
        })
        // id の一覧は JSON 1 つで渡す。D1 は 1 文のバインド値を 100 個までに制限するので、
        // inArray で 1 個ずつ渡すと、契約の上限（100 件）ちょうどの更新が通らない
        .where(
          sql`${categories.id} IN (SELECT value FROM json_each(${JSON.stringify(updatedIds)}))`,
        );
      const statements = [
        ...writes.filter((w) => w.kind === "update"),
        ...writes.filter((w) => w.kind === "insert"),
      ].map(statement);
      if (statements.length === 0) {
        return Result.ok(await list());
      }
      // 最初に版を「読んだ版 + 1」へ上げる。読んだ後に別の書き込みが版を上げていれば、
      // トリガー（migrations/0001_triggers.sql）が止め、仮の名前を含めてバッチ全体が取り消される
      const bump = db.update(settings).set({ categoryRevision: revision + 1 });
      try {
        // 途中で失敗したら、すべて取り消されるよう、1 回のバッチ（トランザクション）で書く
        await db.batch([bump, release, ...statements]);
      } catch (error) {
        if (failedWith(error, "categories_changed")) {
          return Result.err({ type: "CategoriesChanged" });
        }
        if (failedWith(error, "shortcut_default_category_archived")) {
          return Result.err({ type: "ShortcutDefaultCategoryArchived" });
        }
        throw error;
      }
      return Result.ok(await list());
    },
  };
};
