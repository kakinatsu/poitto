import { and, desc, eq } from "drizzle-orm";
import type { ReminderRepository } from "../../usecase/ports";
import type { Database } from "../client";
import { readInstant, writeInstant } from "../column-codec";
import { settlements, pushSubscriptions as subscriptions } from "../schema";

export const reminderRepository = (db: Database): ReminderRepository => ({
  async save({ endpoint, keys }, at) {
    await db
      .insert(subscriptions)
      .values({ endpoint, ...keys, createdAt: writeInstant(at) })
      .onConflictDoUpdate({ target: subscriptions.endpoint, set: keys });
  },
  async remove(endpoint) {
    await db.delete(subscriptions).where(eq(subscriptions.endpoint, endpoint));
  },
  async removeExpired({ endpoint, keys }) {
    await db
      .delete(subscriptions)
      .where(
        and(
          eq(subscriptions.endpoint, endpoint),
          eq(subscriptions.p256dh, keys.p256dh),
          eq(subscriptions.auth, keys.auth),
        ),
      );
  },
  async list() {
    const rows = await db.select().from(subscriptions);
    return rows.map(({ endpoint, p256dh, auth }) => ({ endpoint, keys: { p256dh, auth } }));
  },
  async latestCompletion() {
    const [row] = await db
      .select({ at: settlements.completedAt })
      .from(settlements)
      .where(eq(settlements.status, "completed"))
      .orderBy(desc(settlements.completedAt))
      .limit(1);
    return row?.at ? readInstant(row.at, "settlements.completed_at") : null;
  },
});
