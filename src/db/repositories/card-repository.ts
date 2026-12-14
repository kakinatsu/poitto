import { Result } from "better-result";
import { asc, eq, sql } from "drizzle-orm";
import type { Card, CardWrite } from "../../domain/card/card";
import type { CardRepository } from "../../usecase/ports";
import { type Database, failedWith, onlyRow } from "../client";
import { readId, readInstant, readText, writeInstant } from "../column-codec";
import { cards, settings } from "../schema";

type Row = typeof cards.$inferSelect;

export const readCard = (row: Row): Card => ({
  id: readId<"Card">(row.id, "cards.id"),
  name: readText(row.name, "cards.name"),
  archivedAt: row.archivedAt === null ? null : readInstant(row.archivedAt, "cards.archived_at"),
});

const columns = (write: CardWrite) => ({
  name: write.fields.name,
  sortOrder: write.sortOrder,
  archivedAt: write.fields.archivedAt === null ? null : writeInstant(write.fields.archivedAt),
});

export const cardRepository = (db: Database): CardRepository => {
  const statement = (write: CardWrite) => {
    switch (write.kind) {
      case "insert":
        return db.insert(cards).values(columns(write));
      case "update":
        return db.update(cards).set(columns(write)).where(eq(cards.id, write.id));
    }
  };

  const listQuery = () => db.select().from(cards).orderBy(asc(cards.sortOrder), asc(cards.id));

  const list = async (): Promise<readonly Card[]> => (await listQuery()).map(readCard);

  return {
    list,
    async snapshot() {
      const [rows, revisions] = await db.batch([
        listQuery(),
        db.select({ revision: settings.cardRevision }).from(settings),
      ]);
      const { revision } = onlyRow(revisions, "settings.card_revision");
      return { cards: rows.map(readCard), revision };
    },
    async save(writes, revision) {
      const updatedIds = writes.flatMap((w) => (w.kind === "update" ? [w.id] : []));
      const written = writes.map((w) => w.fields.name).join("");
      // 0 件の保存でも版を照合・更新する（domain-design §7.2.1）。
      const bump = db.update(settings).set({ cardRevision: revision + 1 });
      const release = db
        .update(cards)
        .set({
          name: sql`char(1) || ${cards.id} || char(1) || (SELECT coalesce(group_concat(${cards.name}, ''), '') FROM ${cards}) || ${written}`,
        })
        .where(sql`${cards.id} IN (SELECT value FROM json_each(${JSON.stringify(updatedIds)}))`);
      const statements = [
        ...writes.filter((w) => w.kind === "update"),
        ...writes.filter((w) => w.kind === "insert"),
      ].map(statement);
      try {
        await db.batch([bump, release, ...statements]);
      } catch (error) {
        if (failedWith(error, "cards_changed")) {
          return Result.err({ type: "CardsChanged" });
        }
        throw error;
      }
      return Result.ok(await list());
    },
  };
};
